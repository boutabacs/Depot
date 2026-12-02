require("dotenv").config();

const { Pool, types } = require("pg");

// NUMERIC (OID 1700) -> Number, so API responses keep returning JS numbers
// exactly like the previous MongoDB layer did (frontends call e.g. amount.toFixed()).
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
// BIGINT (OID 20) -> Number (order_items.id)
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Never crash the process on an unexpected idle-client error: report it and
// let the pool recycle the connection. This is what allows a backend instance
// to survive a database failover.
pool.on("error", (err) => {
  console.error("[db] unexpected idle client error:", err.message);
});

const query = (text, params) => pool.query(text, params);

// Run several statements inside a single transaction (used for order + stock).
const withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {
      /* ignore rollback errors */
    }
    throw err;
  } finally {
    client.release();
  }
};

// Lightweight health probe used by GET /health. Never exposes secrets.
const checkHealth = async () => {
  const started = Date.now();
  try {
    await pool.query("SELECT 1");
    return { connected: true, latencyMs: Date.now() - started };
  } catch (err) {
    return {
      connected: false,
      latencyMs: Date.now() - started,
      error: err.code || err.message,
    };
  }
};

module.exports = { pool, query, withTransaction, checkHealth };
