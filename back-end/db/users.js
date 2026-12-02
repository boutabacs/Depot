const crypto = require("crypto");
const { query } = require("../config/db");

// 24-hex id, byte-compatible with the previous MongoDB ObjectId strings.
const newId = () => crypto.randomBytes(12).toString("hex");

const COLS = `
  id           AS "_id",
  username,
  email,
  password,
  first_name   AS "firstName",
  last_name    AS "lastName",
  website,
  description,
  img,
  is_admin     AS "isAdmin",
  created_at   AS "createdAt",
  updated_at   AS "updatedAt"
`;

async function create(data) {
  const { rows } = await query(
    `INSERT INTO users
       (id, username, email, password, first_name, last_name, website, description, img, is_admin)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING ${COLS}`,
    [
      newId(),
      data.username,
      data.email,
      data.password,
      data.firstName ?? null,
      data.lastName ?? null,
      data.website ?? null,
      data.description ?? null,
      data.img ?? null,
      data.isAdmin ?? false,
    ],
  );
  return rows[0];
}

async function findByUsername(username) {
  const { rows } = await query(
    `SELECT ${COLS} FROM users WHERE username = $1`,
    [username],
  );
  return rows[0] || null;
}

async function findById(id) {
  const { rows } = await query(`SELECT ${COLS} FROM users WHERE id = $1`, [id]);
  return rows[0] || null;
}

async function findAll() {
  const { rows } = await query(
    `SELECT ${COLS} FROM users ORDER BY created_at DESC`,
  );
  return rows;
}

// `fields` uses camelCase keys, mirroring the old update payload.
async function update(id, fields = {}) {
  const map = {
    username: "username",
    firstName: "first_name",
    lastName: "last_name",
    email: "email",
    website: "website",
    description: "description",
    img: "img",
    password: "password",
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
    `UPDATE users SET ${sets.join(", ")} WHERE id = $${i} RETURNING ${COLS}`,
    values,
  );
  return rows[0] || null;
}

async function remove(id) {
  const res = await query(`DELETE FROM users WHERE id = $1`, [id]);
  return res.rowCount > 0;
}

module.exports = {
  create,
  findByUsername,
  findById,
  findAll,
  update,
  remove,
  newId,
};
