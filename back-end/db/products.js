const crypto = require("crypto");
const { query, withTransaction } = require("../config/db");

const newId = () => crypto.randomBytes(12).toString("hex");

const COLS = `
  id          AS "_id",
  title,
  "desc",
  img,
  categories,
  size,
  color,
  price,
  in_stock    AS "inStock",
  stock,
  reserved,
  GREATEST(stock - reserved, 0) AS available,
  created_at  AS "createdAt",
  updated_at  AS "updatedAt"
`;

// Fields the API accepts for create/update (camelCase). "_id"/timestamps are ignored.
function pickFields(data = {}) {
  const map = {
    title: "title",
    desc: '"desc"',
    img: "img",
    categories: "categories",
    size: "size",
    color: "color",
    price: "price",
    inStock: "in_stock",
  };
  const cols = [];
  const values = [];

  for (const [key, col] of Object.entries(map)) {
    if (data[key] !== undefined) {
      cols.push(col);
      values.push(data[key]);
    }
  }

  // Quantité physique : entier >= 0 (jamais de stock négatif).
  if (data.stock !== undefined) {
    const stock = Math.trunc(Number(data.stock));
    if (!Number.isFinite(stock) || stock < 0) {
      throw Object.assign(new Error("La quantité en stock doit être un entier positif ou nul."), {
        statusCode: 400,
      });
    }
    cols.push("stock");
    values.push(stock);
    // Si la disponibilité n'est pas envoyée explicitement, on la dérive du stock.
    if (data.inStock === undefined) {
      cols.push("in_stock");
      values.push(stock > 0);
    }
  }

  return { cols, values, startIndex: 1 };
}

async function createProduct(data) {
  const { cols, values } = pickFields(data);
  const { rows } = await query(
    `INSERT INTO products (id, ${cols.join(", ")})
     VALUES ($1, ${values.map((_, idx) => `$${idx + 2}`).join(", ")})
     RETURNING ${COLS}`,
    [newId(), ...values],
  );
  return rows[0];
}

async function updateProduct(id, data) {
  const { cols, values } = pickFields(data);
  if (cols.length === 0) return findProductById(id);

  // Le stock physique ne peut pas descendre sous les unités déjà réservées.
  if (data.stock !== undefined) {
    const current = await findProductById(id);
    if (current && Number(data.stock) < current.reserved) {
      throw Object.assign(
        new Error(
          `Le stock (${data.stock}) ne peut pas être inférieur aux ${current.reserved} unité(s) réservée(s) par des commandes en cours.`,
        ),
        { statusCode: 409 },
      );
    }
  }

  const sets = cols.map((col, idx) => `${col} = $${idx + 1}`);
  sets.push(`updated_at = now()`);
  values.push(id);

  const { rows } = await query(
    `UPDATE products SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING ${COLS}`,
    values,
  );
  return rows[0] || null;
}

// Suppression d'un produit.
//
// Regle : le produit n'est supprimable que si TOUTES les commandes qui le
// referencent sont annulees. Une annulation a deja restitue le stock
// (reservation passee en 'released', "available" re-incremente), donc ces
// commandes ne portent plus qu'un historique. On les supprime avec le produit
// dans une meme transaction (order_items et stock_reservations suivent via
// ON DELETE CASCADE), afin de satisfaire la contrainte de cle etrangere
// order_items_product_id_fkey sans laisser de commande vide.
//
// Des qu'une commande non annulee (pending/validated/delivered...) reference
// le produit, on refuse en 409 : supprimer le produit effacerait l'historique
// d'une vente reelle.
async function removeProduct(id) {
  return withTransaction(async (client) => {
    const exists = await client.query(`SELECT 1 FROM products WHERE id = $1`, [id]);
    if (exists.rowCount === 0) return false;

    const refs = await client.query(
      `SELECT DISTINCT o.id, o.status
         FROM orders o
        WHERE EXISTS (SELECT 1 FROM order_items oi
                       WHERE oi.order_id = o.id AND oi.product_id = $1)
           OR EXISTS (SELECT 1 FROM stock_reservations sr
                       WHERE sr.order_id = o.id AND sr.product_id = $1)`,
      [id],
    );

    const blocking = refs.rows.filter((row) => row.status !== "cancelled");
    if (blocking.length > 0) {
      throw Object.assign(
        new Error(
          `Ce produit est référencé par ${blocking.length} commande(s) non annulée(s) : ` +
            "sa suppression effacerait l'historique des ventes. " +
            "Annulez ou traitez ces commandes avant de le supprimer.",
        ),
        { statusCode: 409 },
      );
    }

    // Toutes les commandes liees sont annulees : on nettoie cet historique
    // devenu inutile (leur stock a deja ete rendu) puis le produit.
    for (const order of refs.rows) {
      await client.query(`DELETE FROM orders WHERE id = $1`, [order.id]);
    }
    const res = await client.query(`DELETE FROM products WHERE id = $1`, [id]);
    return res.rowCount > 0;
  });
}

async function findProductById(id) {
  const { rows } = await query(`SELECT ${COLS} FROM products WHERE id = $1`, [
    id,
  ]);
  return rows[0] || null;
}

// Mirrors the original query options: ?new, ?category, ?search.
async function queryProducts({ isNew, category, search } = {}) {
  if (isNew) {
    const { rows } = await query(
      `SELECT ${COLS} FROM products ORDER BY created_at DESC LIMIT 1`,
    );
    return rows;
  }
  if (category) {
    const { rows } = await query(
      `SELECT ${COLS} FROM products WHERE categories @> ARRAY[$1]::text[]`,
      [category],
    );
    return rows;
  }
  if (search) {
    const { rows } = await query(
      `SELECT ${COLS} FROM products
        WHERE title ILIKE $1 OR "desc" ILIKE $1`,
      [`%${search}%`],
    );
    return rows;
  }
  const { rows } = await query(`SELECT ${COLS} FROM products`);
  return rows;
}

module.exports = {
  createProduct,
  updateProduct,
  removeProduct,
  findProductById,
  queryProducts,
};
