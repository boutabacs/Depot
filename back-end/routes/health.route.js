const express = require("express");
const router = express.Router();
const { checkHealth } = require("../config/db");

// LIVENESS probe: le process applicatif repond (AUCUN test de dependance).
// Utilise par HAProxy pour decider si l'instance reste dans le pool.
// Ainsi une panne de la base ne retire PAS les instances applicatives du LB :
// c'est le test de la couche app, distinct de celui de la couche DB.
router.get("/live", (req, res) => {
  res.status(200).json({
    status: "ok",
    instanceId: process.env.INSTANCE_ID || "unknown",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// READINESS probe: verifie les dependances (base de donnees).
// Utilise par le monitoring : 200 si la base est joignable, 503 sinon.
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
