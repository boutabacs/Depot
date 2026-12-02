const express = require("express");
const router = express.Router();
const {
  register,
  login,
  getAllUsers,
  deleteUser,
  updateUser,
} = require("../controllers/user.controller");
const { verifyTokenAndAdmin, verifyTokenAndAuthorization } = require("../middleware/verifyToken");


router.post("/register", register);

router.post("/login", login);

router.put("/:id", verifyTokenAndAuthorization, updateUser);

router.get("/users", verifyTokenAndAdmin, getAllUsers);

router.delete("/users/:id", verifyTokenAndAdmin, deleteUser);

module.exports = router;
