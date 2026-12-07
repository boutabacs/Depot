const crypto = require("crypto");
const { query } = require("../config/db");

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

async function removeProduct(id) {
  const res = await query(`DELETE FROM products WHERE id = $1`, [id]);
  return res.rowCount > 0;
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
