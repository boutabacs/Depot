const users = require("../db/users");
const CryptoJS = require("crypto-js");
const jwt = require("jsonwebtoken");

// register
const register = async (req, res) => {
  try {
    const savedUser = await users.create({
      username: req.body.username,
      email: req.body.email,
      password: CryptoJS.AES.encrypt(
        req.body.password,
        process.env.PASS_SEC,
      ).toString(),
    });

    const { password, ...others } = savedUser;
    res.status(201).json(others);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(400).json("Username or Email already exists!");
    }
    res.status(500).json(err);
  }
};

// login
const login = async (req, res) => {
  try {
    const user = await users.findByUsername(req.body.username);
    if (!user) return res.status(401).json("Wrong User Name");

    const hashedPassword = CryptoJS.AES.decrypt(
      user.password,
      process.env.PASS_SEC,
    );
    const originalPassword = hashedPassword.toString(CryptoJS.enc.Utf8);

    if (originalPassword !== req.body.password) {
      return res.status(401).json("Wrong Password");
    }

    const accessToken = jwt.sign(
      {
        id: user._id,
        isAdmin: user.isAdmin,
      },
      process.env.JWT_SEC,
      { expiresIn: "3d" },
    );

    const { password, ...others } = user;
    res.status(200).json({ ...others, accessToken });
  } catch (err) {
    res.status(500).json(err);
  }
};

const getAllUsers = async (req, res) => {
  try {
    const allUsers = await users.findAll();
    res.status(200).json(allUsers);
  } catch (err) {
    res.status(500).json(err);
  }
};

const deleteUser = async (req, res) => {
  try {
    await users.remove(req.params.id);
    res.status(200).json("User has been deleted...");
  } catch (err) {
    res.status(500).json(err);
  }
};

// update user
const updateUser = async (req, res) => {
  const updateData = {};
  const fields = [
    "username",
    "firstName",
    "lastName",
    "email",
    "website",
    "description",
    "img",
  ];
  fields.forEach((field) => {
    if (req.body[field] !== undefined) {
      updateData[field] = req.body[field];
    }
  });

  if (req.body.password && req.body.password.trim() !== "") {
    updateData.password = CryptoJS.AES.encrypt(
      req.body.password,
      process.env.PASS_SEC,
    ).toString();
  }

  try {
    const updatedUser = await users.update(req.params.id, updateData);
    if (!updatedUser) return res.status(404).json("User not found!");

    const { password, ...others } = updatedUser;
    res.status(200).json(others);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(400).json("Username or Email already exists!");
    }
    res.status(500).json(err.message || "Internal Server Error");
  }
};

module.exports = { register, login, getAllUsers, deleteUser, updateUser };
