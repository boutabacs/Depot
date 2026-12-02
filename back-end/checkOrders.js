require("dotenv").config();

const { pool } = require("./config/db");
const orders = require("./db/orders");

const checkOrders = async () => {
  try {
    console.log("Connected to PostgreSQL");
    const all = await orders.findAll();
    console.log(`Found ${all.length} orders:`);
    console.log(JSON.stringify(all, null, 2));
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

checkOrders();
