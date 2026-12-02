require("dotenv").config();

const CryptoJS = require("crypto-js");
const { pool } = require("./config/db");
const users = require("./db/users");

const seedAdmin = async () => {
  try {
    console.log("Connected to PostgreSQL for admin seeding...");

    const { rows } = await pool.query(
      `SELECT username, email FROM users WHERE is_admin = TRUE LIMIT 1`,
    );
    if (rows[0]) {
      console.log("Admin user already exists!");
      console.log("Username:", rows[0].username);
      console.log("Email:", rows[0].email);
      return;
    }

    await users.create({
      username: "admin",
      email: "admin@depot.com",
      password: CryptoJS.AES.encrypt(
        "admin123",
        process.env.PASS_SEC,
      ).toString(),
      isAdmin: true,
      firstName: "Admin",
      lastName: "DEPOT",
    });

    console.log("\n========================================");
    console.log("Admin user created successfully!");
    console.log("========================================");
    console.log("Username: admin");
    console.log("Email: admin@depot.com");
    console.log("Password: admin123");
    console.log("========================================");
    console.log(
      "\nIMPORTANT: Change the admin password immediately after first login!",
    );
  } catch (err) {
    console.error("Error seeding admin user:", err);
    process.exitCode = 1;
  } finally {
    await pool.end();
    console.log("\nConnection closed.");
  }
};

seedAdmin();
