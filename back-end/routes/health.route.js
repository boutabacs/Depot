const express = require("express");
const router = express.Router();
const { checkHealth } = require("../config/db");

// Public, secret-free health endpoint.
// Used by HAProxy HTTP health checks and by the monitoring scripts.
router.get("/", async (req, res) => {
  const db = await checkHealth();
  const healthy = db.connected;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? "ok" : "degraded",
    instanceId: process.env.INSTANCE_ID || "unknown",
    port: Number(process.env.PORT) || null,
    uptimeSeconds: Math.round(process.uptime()),
    version: require("../package.json").version,
    timestamp: new Date().toISOString(),
    db: {
      connected: db.connected,
      latencyMs: db.latencyMs,
    },
  });
});

module.exports = router;
