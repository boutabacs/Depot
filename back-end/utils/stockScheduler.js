const orders = require("../db/orders");

// Intervalle de libération des réservations expirées (paiement en ligne
// abandonné). Idempotent : chaque instance peut le lancer sans risque.
const INTERVAL_MS = Number(process.env.STOCK_CLEANUP_INTERVAL_MS || 60_000);

const tick = async () => {
  try {
    const released = await orders.releaseExpiredReservations();
    if (released > 0) {
      console.log(`[stock] ${released} réservation(s) expirée(s) libérée(s)`);
    }
  } catch (err) {
    console.error("[stock] échec de la libération des réservations:", err.message);
  }
};

// Retourne une fonction d'arrêt pour le shutdown gracieux.
const startStockScheduler = () => {
  tick();
  const timer = setInterval(tick, INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();
  return () => clearInterval(timer);
};

module.exports = { startStockScheduler };
