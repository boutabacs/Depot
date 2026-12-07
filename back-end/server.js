require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { pool } = require("./config/db");

const app = express();

app.use(cors());
app.use(express.json());

// Log all requests for debugging
app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

const port = process.env.PORT || 5000;
const instanceId = process.env.INSTANCE_ID || "unknown";

// Health endpoint (no secrets) - used by HAProxy and the monitoring scripts.
app.use("/health", require("./routes/health.route"));

app.use("/api/v1/product", require("./routes/product.route"));
app.use("/api/v1/auth", require("./routes/user.route"));
app.use("/api/v1/order", require("./routes/order.route"));
app.use("/api/v1/stripe", require("./routes/stripe.route"));
app.use("/api/v1/contact", require("./routes/contact.route"));

const server = app.listen(port, "0.0.0.0", () => {
  console.log(
    `[${instanceId}] Server is running on port http://localhost:${port}`,
  );
});

// Libère périodiquement le stock des commandes en ligne non payées.
const { startStockScheduler } = require("./utils/stockScheduler");
const stopStockScheduler = startStockScheduler();

// Graceful shutdown so restarts (and the dual-instance scripts) do not leak
// listeners or leave idle DB connections behind.
const shutdown = (signal) => {
  console.log(`[${instanceId}] ${signal} received, shutting down...`);
  stopStockScheduler();
  server.close(async () => {
    try {
      await pool.end();
    } catch (_) {
      /* ignore */
    }
    process.exit(0);
  });
  // Force exit if connections refuse to drain.
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
