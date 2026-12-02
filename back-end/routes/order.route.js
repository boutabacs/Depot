const express = require("express");
const router = express.Router();
const {
  createOrder,
  updateOrder,
  deleteOrder,
  getUserOrders,
  getAllOrders,
  getMonthlyIncome,
  downloadInvoice,
} = require("../controllers/order.controller");
const { verifyToken, verifyTokenAndAuthorization, verifyTokenAndAdmin } = require("../middleware/verifyToken");

// create
router.post("/", verifyToken, createOrder);

// update
router.put("/:id", verifyTokenAndAdmin, updateOrder);

router.delete("/:id", verifyTokenAndAdmin, deleteOrder);

router.get("/find/:userId", verifyTokenAndAuthorization, getUserOrders);

router.get("/invoice/:id", verifyToken, downloadInvoice);

router.get("/", verifyTokenAndAdmin, getAllOrders);

router.get("/income", verifyTokenAndAdmin, getMonthlyIncome);

module.exports = router;
