const crypto = require("crypto");
const { query, withTransaction } = require("../config/db");

const newId = () => crypto.randomBytes(12).toString("hex");

// Durée pendant laquelle une commande en ligne non payée garde son stock.
const RESERVATION_TTL_MINUTES = 15;

const COLS = `
  id               AS "_id",
  user_id          AS "userId",
  amount,
  address,
  status,
  payment_method   AS "paymentMethod",
  payment_id       AS "paymentId",
  paid_at          AS "paidAt",
  idempotency_key  AS "idempotencyKey",
  created_at       AS "createdAt",
  updated_at       AS "updatedAt"
`;

// Rebuilds the embedded { productId, quantity } array expected by clients/invoices.
async function attachItems(orders) {
  if (!orders || orders.length === 0) return orders;
  const ids = orders.map((o) => o._id);
  const { rows } = await query(
    `SELECT order_id AS "orderId", product_id AS "productId",
            quantity, unit_price AS "unitPrice", title
       FROM order_items
      WHERE order_id = ANY($1::text[])
      ORDER BY id`,
    [ids],
  );
  const byOrder = new Map(ids.map((id) => [id, []]));
  for (const r of rows) {
    byOrder.get(r.orderId).push({
      productId: r.productId,
      quantity: r.quantity,
      unitPrice: r.unitPrice,
      title: r.title,
    });
  }
  for (const o of orders) o.products = byOrder.get(o._id) || [];
  return orders;
}

// ---------------------------------------------------------------------------
//  Erreurs HTTP typées : le contrôleur renvoie err.statusCode au client.
// ---------------------------------------------------------------------------
const httpError = (statusCode, message) =>
  Object.assign(new Error(message), { statusCode });
// Sentinelle interne : clé d'idempotence déjà utilisée (course concurrente).
const DUPLICATE_KEY = Object.assign(new Error("duplicate idempotency key"), {
  duplicate: true,
});

// Normalise le panier reçu du client : ne garde que { productId, quantity },
// fusionne les doublons et rejette toute quantité invalide.
function normalizeItems(products = []) {
  const merged = new Map();
  for (const p of products) {
    const productId = p.productId || p._id;
    const quantity = Number(p.quantity);
    if (!productId) {
      throw httpError(400, "Chaque ligne doit contenir un productId.");
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw httpError(
        400,
        "Chaque ligne doit contenir une quantité entière strictement positive.",
      );
    }
    merged.set(productId, (merged.get(productId) || 0) + quantity);
  }
  // Tri déterministe : évite les interblocages quand deux commandes
  // verrouillent les mêmes produits dans un ordre différent.
  return [...merged.entries()]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => (a.productId < b.productId ? -1 : 1));
}

// ---------------------------------------------------------------------------
//  Réservations de stock
//    disponible = stock (physique) - reserved (commandes en cours)
// ---------------------------------------------------------------------------

function sumByProduct(rows) {
  const byProduct = new Map();
  for (const row of rows) {
    byProduct.set(
      row.product_id,
      (byProduct.get(row.product_id) || 0) + row.quantity,
    );
  }
  return [...byProduct.entries()];
}

// Verrouille les produits de la commande (ordre des ids garanti par normalizeItems).
async function lockProducts(client, ids) {
  const { rows } = await client.query(
    `SELECT id, title, price, stock, reserved
       FROM products
      WHERE id = ANY($1::text[])
      FOR UPDATE`,
    [ids],
  );
  return new Map(rows.map((r) => [r.id, r]));
}

// Ajoute des unités réservées, sans jamais dépasser le stock physique.
async function incrementReserved(client, productId, quantity, title) {
  const res = await client.query(
    `UPDATE products
        SET reserved = reserved + $2, updated_at = now()
      WHERE id = $1 AND reserved + $2 <= stock`,
    [productId, quantity],
  );
  if (res.rowCount === 0) {
    throw httpError(409, `Stock insuffisant pour "${title}".`);
  }
}

// Libère les réservations actives d'une commande (annulation, expiration).
async function releaseOrderReservations(client, orderId) {
  const { rows } = await client.query(
    `UPDATE stock_reservations
        SET status = 'released', updated_at = now()
      WHERE order_id = $1 AND status = 'active'
      RETURNING product_id, quantity`,
    [orderId],
  );
  for (const [productId, quantity] of sumByProduct(rows)) {
    await client.query(
      `UPDATE products
          SET reserved = GREATEST(reserved - $2, 0), updated_at = now()
        WHERE id = $1`,
      [productId, quantity],
    );
  }
}

// Livraison effectuée : les unités quittent le stock physique.
async function consumeOrderReservations(client, orderId) {
  const { rows } = await client.query(
    `UPDATE stock_reservations
        SET status = 'consumed', updated_at = now()
      WHERE order_id = $1 AND status = 'active'
      RETURNING product_id, quantity`,
    [orderId],
  );
  for (const [productId, quantity] of sumByProduct(rows)) {
    const res = await client.query(
      `UPDATE products
          SET stock = stock - $2, reserved = reserved - $2, updated_at = now()
        WHERE id = $1 AND stock >= $2 AND reserved >= $2`,
      [productId, quantity],
    );
    if (res.rowCount === 0) {
      // Défense en profondeur : l'invariant reserved <= stock est garanti.
      throw httpError(409, `Stock incohérent pour le produit ${productId}.`);
    }
  }
}

// Réactive une commande annulée : recrée ses réservations si possible.
async function reReserveOrder(client, order) {
  const active = await client.query(
    `SELECT 1 FROM stock_reservations
      WHERE order_id = $1 AND status = 'active' LIMIT 1`,
    [order._id],
  );
  if (active.rowCount > 0) return;

  const { rows: items } = await client.query(
    `SELECT product_id, quantity FROM order_items WHERE order_id = $1`,
    [order._id],
  );
  if (items.length === 0) return;

  const byId = await lockProducts(client, [
    ...new Set(items.map((i) => i.product_id)),
  ]);

  // COD et commandes déjà payées : pas d'expiration. Commande en ligne en
  // attente de paiement : nouvelle fenêtre de 15 minutes.
  const expiresAt =
    order.paid_at || order.payment_method !== "stripe"
      ? null
      : new Date(Date.now() + RESERVATION_TTL_MINUTES * 60 * 1000);

  for (const item of items) {
    const p = byId.get(item.product_id);
    if (!p) throw httpError(400, `Produit introuvable : ${item.product_id}`);
    const available = p.stock - p.reserved;
    if (available < item.quantity) {
      throw httpError(
        409,
        `Stock insuffisant pour "${p.title}" (disponible : ${available}, demandé : ${item.quantity}).`,
      );
    }
    await client.query(
      `INSERT INTO stock_reservations (order_id, product_id, quantity, expires_at)
       VALUES ($1,$2,$3,$4)`,
      [order._id, item.product_id, item.quantity, expiresAt],
    );
    await incrementReserved(client, item.product_id, item.quantity, p.title);
  }
}

// Libère les réservations expirées (paiement en ligne abandonné) et annule
// les commandes concernées. Idempotent et sûr en multi-instances.
async function releaseExpiredReservations() {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, order_id, product_id, quantity
         FROM stock_reservations
        WHERE status = 'active'
          AND expires_at IS NOT NULL
          AND expires_at < now()
        FOR UPDATE SKIP LOCKED`,
    );
    if (rows.length === 0) return 0;

    await client.query(
      `UPDATE stock_reservations
          SET status = 'released', updated_at = now()
        WHERE id = ANY($1::bigint[])`,
      [rows.map((r) => r.id)],
    );
    for (const [productId, quantity] of sumByProduct(rows)) {
      await client.query(
        `UPDATE products
            SET reserved = GREATEST(reserved - $2, 0), updated_at = now()
          WHERE id = $1`,
        [productId, quantity],
      );
    }

    // Une commande en attente dont toutes les réservations ont expiré ne
    // pourra jamais être payée : on l'annule.
    const orderIds = [...new Set(rows.map((r) => r.order_id))];
    await client.query(
      `UPDATE orders o
          SET status = 'cancelled', updated_at = now()
        WHERE o.id = ANY($1::text[])
          AND o.status = 'pending'
          AND NOT EXISTS (
            SELECT 1 FROM stock_reservations r
             WHERE r.order_id = o.id AND r.status = 'active'
          )`,
      [orderIds],
    );
    return rows.length;
  });
}

async function findByKey(key) {
  const { rows } = await query(
    `SELECT ${COLS} FROM orders WHERE idempotency_key = $1`,
    [key],
  );
  if (!rows[0]) return null;
  await attachItems(rows);
  return rows[0];
}

// Creates the order, its line items and its stock reservations atomically.
// - le montant est TOUJOURS recalculé côté serveur (le client ne fait pas foi) ;
// - le stock disponible (stock - reserved) est vérifié puis réservé ;
// - la clé d'idempotence garantit qu'un rejeu ne crée pas de doublon.
async function create(data) {
  const key = data.idempotencyKey ?? null;

  // Rejeu immédiat d'une requête déjà traitée : on renvoie la commande existante.
  if (key) {
    const existing = await findByKey(key);
    if (existing) return existing;
  }

  const requested = normalizeItems(data.products);
  if (requested.length === 0) {
    throw httpError(400, "La commande ne contient aucun produit.");
  }

  const orderId = newId();
  const paymentMethod = data.paymentMethod || "cash";
  const status = data.status || "pending";
  const isPaid = Boolean(data.paidAt);

  // Commande en ligne non payée : le stock est retenu 15 minutes max.
  // COD / commande déjà payée : la réservation ne s'expire pas seule.
  const expiresAt =
    data.reservationExpiresAt !== undefined
      ? data.reservationExpiresAt
      : paymentMethod === "stripe" && !isPaid
        ? new Date(Date.now() + RESERVATION_TTL_MINUTES * 60 * 1000)
        : null;

  try {
    await withTransaction(async (client) => {
      const byId = await lockProducts(
        client,
        requested.map((r) => r.productId),
      );

      // 1. Contrôle d'existence puis de disponibilité (stock - réservé).
      const lines = [];
      let amount = 0;
      for (const item of requested) {
        const p = byId.get(item.productId);
        if (!p) {
          throw httpError(400, `Produit introuvable : ${item.productId}`);
        }
        const available = p.stock - p.reserved;
        if (available < item.quantity) {
          throw httpError(
            409,
            `Stock insuffisant pour "${p.title}" (disponible : ${available}, demandé : ${item.quantity}).`,
          );
        }
        amount += Number(p.price) * item.quantity;
        lines.push({
          productId: p.id,
          quantity: item.quantity,
          unitPrice: p.price,
          title: p.title,
        });
      }
      amount = Math.round(amount * 100) / 100;

      // 2. Insertion de la commande ; l'index UNIQUE sur idempotency_key
      //    neutralise toute requête concurrente portant la même clé.
      const inserted = await client.query(
        `INSERT INTO orders
           (id, user_id, amount, address, status, payment_method, payment_id, paid_at, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING id`,
        [
          orderId,
          data.userId,
          amount,
          data.address,
          status,
          paymentMethod,
          data.paymentId ?? null,
          data.paidAt ?? null,
          key,
        ],
      );
      if (inserted.rowCount === 0) {
        // Doublon concurrent : on annule (ROLLBACK) les réservations.
        throw DUPLICATE_KEY;
      }

      // 3. Lignes de commande figées au prix courant + réservation du stock.
      for (const line of lines) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, quantity, unit_price, title)
           VALUES ($1,$2,$3,$4,$5)`,
          [
            orderId,
            line.productId,
            line.quantity,
            line.unitPrice,
            line.title,
          ],
        );
        await client.query(
          `INSERT INTO stock_reservations (order_id, product_id, quantity, expires_at)
           VALUES ($1,$2,$3,$4)`,
          [orderId, line.productId, line.quantity, expiresAt],
        );
        await incrementReserved(client, line.productId, line.quantity, line.title);
      }
    });
  } catch (err) {
    if (err && err.duplicate && key) {
      const existing = await findByKey(key);
      if (existing) return existing;
    }
    throw err;
  }

  return findById(orderId);
}

// Met à jour une commande en appliquant les transitions de stock :
//   -> cancelled : libère les réservations actives
//   -> delivered : consomme les réservations (stock physique -X)
//   cancelled -> autre : réserve à nouveau si le stock le permet
async function update(id, fields = {}) {
  let updated = null;

  await withTransaction(async (client) => {
    const { rows: currentRows } = await client.query(
      `SELECT ${COLS} FROM orders WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const current = currentRows[0];
    if (!current) return;

    const nextStatus = fields.status ?? current.status;

    if (nextStatus === "cancelled" && current.status !== "cancelled") {
      await releaseOrderReservations(client, id);
    } else if (current.status === "cancelled" && nextStatus !== "cancelled") {
      await reReserveOrder(client, current);
    }
    if (nextStatus === "delivered" && current.status !== "delivered") {
      await consumeOrderReservations(client, id);
    }

    const map = {
      status: "status",
      paymentMethod: "payment_method",
      paymentId: "payment_id",
      paidAt: "paid_at",
      amount: "amount",
      address: "address",
    };
    const sets = [];
    const values = [];
    let i = 1;
    for (const [key, col] of Object.entries(map)) {
      if (fields[key] !== undefined) {
        sets.push(`${col} = $${i++}`);
        values.push(fields[key]);
      }
    }
    sets.push("updated_at = now()");
    values.push(id);

    const { rows } = await client.query(
      `UPDATE orders SET ${sets.join(", ")} WHERE id = $${i} RETURNING ${COLS}`,
      values,
    );
    updated = rows[0] || null;

    // Une commande payée ne doit plus perdre sa réservation par expiration.
    if (updated && updated.status !== "cancelled") {
      const isPaid = updated.paid_at != null || updated.status === "paid";
      if (isPaid) {
        await client.query(
          `UPDATE stock_reservations
              SET expires_at = NULL, updated_at = now()
            WHERE order_id = $1 AND status = 'active'`,
          [id],
        );
      }
    }
  });

  if (!updated) return null;
  await attachItems([updated]);
  return updated;
}

async function remove(id) {
  return withTransaction(async (client) => {
    const found = await client.query(
      `SELECT id FROM orders WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (found.rowCount === 0) return false;
    // Une suppression manuelle ne doit pas laisser du stock bloqué.
    await releaseOrderReservations(client, id);
    await client.query(`DELETE FROM orders WHERE id = $1`, [id]);
    return true;
  });
}

async function findById(id) {
  const { rows } = await query(`SELECT ${COLS} FROM orders WHERE id = $1`, [id]);
  if (!rows[0]) return null;
  await attachItems(rows);
  return rows[0];
}

async function findByUser(userId) {
  const { rows } = await query(
    `SELECT ${COLS} FROM orders WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId],
  );
  return attachItems(rows);
}

async function findAll() {
  const { rows } = await query(
    `SELECT ${COLS} FROM orders ORDER BY created_at DESC`,
  );
  return attachItems(rows);
}

// Same output shape as the previous Mongo aggregation: [{ _id: month, total }].
async function getMonthlyIncome() {
  const date = new Date();
  const lastMonth = new Date(date.setMonth(date.getMonth() - 1));
  const previousMonth = new Date(new Date().setMonth(lastMonth.getMonth() - 1));

  const { rows } = await query(
    `SELECT EXTRACT(MONTH FROM created_at)::int AS "_id",
            SUM(amount)::numeric                 AS total
       FROM orders
      WHERE created_at >= $1
      GROUP BY 1
      ORDER BY 1`,
    [previousMonth],
  );
  return rows;
}

module.exports = {
  create,
  update,
  remove,
  findById,
  findByUser,
  findAll,
  getMonthlyIncome,
  releaseExpiredReservations,
};
