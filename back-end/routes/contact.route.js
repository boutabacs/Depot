const express = require("express");
const router = express.Router();
const {
  createContact,
  getAllContacts,
  replyContact,
  deleteContact,
} = require("../controllers/contact.controller");
const { verifyTokenAndAdmin } = require("../middleware/verifyToken");

// create (Public)
router.post("/", createContact);

// get all (Admin only)
router.get("/", verifyTokenAndAdmin, getAllContacts);

// reply (Admin only)
router.post("/reply/:id", verifyTokenAndAdmin, replyContact);

// delete (Admin only)
router.delete("/:id", verifyTokenAndAdmin, deleteContact);

module.exports = router;
