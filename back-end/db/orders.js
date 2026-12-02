const crypto = require("crypto");
const { query, withTransaction } = require("../config/db");

const newId = () => crypto.randomBytes(12).toString("hex");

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

async function findByKey(key) {
  const { rows } = await query(
    `SELECT ${COLS} FROM orders WHERE idempotency_key = $1`,
    [key],
  );
  if (!rows[0]) return null;
  await attachItems(rows);
  return rows[0];
}

// Creates the order and its line items atomically, with stock integrity.
// - le montant est TOUJOURS recalculé côté serveur (le client ne fait pas foi) ;
// - le stock est vérifié puis décrémenté atomiquement (jamais négatif) ;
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

  try {
    await withTransaction(async (client) => {
      const ids = requested.map((r) => r.productId);

      // 1. Lecture verrouillée des produits (prix + stock de référence).
      const { rows } = await client.query(
        `SELECT id, title, price, stock
           FROM products
          WHERE id = ANY($1::text[])
          FOR UPDATE`,
        [ids],
      );
      const byId = new Map(rows.map((r) => [r.id, r]));

      // 2. Contrôle d'existence puis de disponibilité du stock.
      const lines = [];
      let amount = 0;
      for (const item of requested) {
        const p = byId.get(item.productId);
        if (!p) {
          throw httpError(400, `Produit introuvable : ${item.productId}`);
        }
        if (p.stock < item.quantity) {
          throw httpError(
            409,
            `Stock insuffisant pour "${p.title}" (disponible : ${p.stock}, demandé : ${item.quantity}).`,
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

      // 3. Décrémentation atomique, protégée par la garde "stock >= quantité".
      for (const line of lines) {
        const res = await client.query(
          `UPDATE products
              SET stock = stock - $2, updated_at = now()
            WHERE id = $1 AND stock >= $2`,
          [line.productId, line.quantity],
        );
        if (res.rowCount === 0) {
          // Défense en profondeur (course concurrente malgré le FOR UPDATE).
          throw httpError(
            409,
            `Stock insuffisant pour "${line.title}".`,
          );
        }
      }

      // 4. Insertion de la commande ; l'index UNIQUE sur idempotency_key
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
          data.status || "pending",
          data.paymentMethod || "cash",
          data.paymentId ?? null,
          data.paidAt ?? null,
          key,
        ],
      );
      if (inserted.rowCount === 0) {
        // Doublon concurrent : on annule (ROLLBACK) les décréments de stock.
        throw DUPLICATE_KEY;
      }

      // 5. Lignes de commande figées au prix courant.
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

async function update(id, fields = {}) {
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
  if (sets.length === 0) return findById(id);

  sets.push("updated_at = now()");
  values.push(id);
  const { rows } = await query(
    `UPDATE orders SET ${sets.join(", ")} WHERE id = $${i} RETURNING ${COLS}`,
    values,
  );
  if (!rows[0]) return null;
  await attachItems(rows);
  return rows[0];
}

async function remove(id) {
  const res = await query(`DELETE FROM orders WHERE id = $1`, [id]);
  return res.rowCount > 0;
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
};
