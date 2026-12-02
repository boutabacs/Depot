const crypto = require("crypto");
const { query } = require("../config/db");

const newId = () => crypto.randomBytes(12).toString("hex");

const COLS = `
  id             AS "_id",
  name,
  email,
  subject,
  message,
  replied,
  reply_message  AS "replyMessage",
  replied_at     AS "repliedAt",
  created_at     AS "createdAt",
  updated_at     AS "updatedAt"
`;

async function create(data) {
  const { rows } = await query(
    `INSERT INTO contacts (id, name, email, subject, message)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING ${COLS}`,
    [newId(), data.name, data.email, data.subject, data.message],
  );
  return rows[0];
}

async function findAll() {
  const { rows } = await query(
    `SELECT ${COLS} FROM contacts ORDER BY created_at DESC`,
  );
  return rows;
}

async function findById(id) {
  const { rows } = await query(`SELECT ${COLS} FROM contacts WHERE id = $1`, [
    id,
  ]);
  return rows[0] || null;
}

async function update(id, fields = {}) {
  const map = {
    replied: "replied",
    replyMessage: "reply_message",
    repliedAt: "replied_at",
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
    `UPDATE contacts SET ${sets.join(", ")} WHERE id = $${i} RETURNING ${COLS}`,
    values,
  );
  return rows[0] || null;
}

async function remove(id) {
  const res = await query(`DELETE FROM contacts WHERE id = $1`, [id]);
  return res.rowCount > 0;
}

module.exports = { create, findAll, findById, update, remove };
