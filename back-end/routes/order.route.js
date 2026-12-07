const express = require("express");
const router = express.Router();
const {
  createOrder,
  updateOrder,
  cancelOrder,
  deleteOrder,
  getUserOrders,
  getAllOrders,
  getMonthlyIncome,
  downloadInvoice,
} = require("../controllers/order.controller");
const { verifyToken, verifyTokenAndAuthorization, verifyTokenAndAdmin } = require("../middleware/verifyToken");

// create
router.post("/", verifyToken, createOrder);

// annulation par le client (propriétaire uniquement, vérifié dans le contrôleur)
router.put("/:id/cancel", verifyToken, cancelOrder);

// update (admin)
router.put("/:id", verifyTokenAndAdmin, updateOrder);

router.delete("/:id", verifyTokenAndAdmin, deleteOrder);

router.get("/find/:userId", verifyTokenAndAuthorization, getUserOrders);

router.get("/invoice/:id", verifyToken, downloadInvoice);

router.get("/", verifyTokenAndAdmin, getAllOrders);

router.get("/income", verifyTokenAndAdmin, getMonthlyIncome);

module.exports = router;
