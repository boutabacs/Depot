require("dotenv").config();

const crypto = require("crypto");
const { pool } = require("./config/db");

const newId = () => crypto.randomBytes(12).toString("hex");

const initialProducts = [
  {
    title: "Basket With Handles",
    desc: "A beautiful handmade basket with natural handles. Perfect for storing blankets or towels.",
    img: "/assets/images/product-1.jpg",
    categories: ["home decor", "basics"],
    price: 160,
    inStock: true,
    stock: 50,
  },
  {
    title: "Flower Vase",
    desc: "Elegant ceramic vase for your fresh flowers. Minimalist design for modern interiors.",
    img: "/assets/images/product-2.jpg",
    categories: ["vases", "decoration"],
    price: 170,
    inStock: true,
    stock: 50,
  },
  {
    title: "Deco Accessory",
    desc: "Small wooden decorative piece to add warmth to your shelves or coffee table.",
    img: "/assets/images/product-3.jpg",
    categories: ["decoration", "home decor"],
    price: 15,
    inStock: true,
    stock: 50,
  },
  {
    title: "Wall Clock",
    desc: "Minimalist silent wall clock with wooden details. Stylish and functional.",
    img: "/assets/images/product-4.jpg",
    categories: ["home decor", "basics"],
    price: 110,
    inStock: true,
    stock: 50,
  },
  {
    title: "Newspaper Storage",
    desc: "Metal and leather magazine holder. Keep your living room organized with style.",
    img: "/assets/images/product-5.jpg",
    categories: ["basics", "home decor"],
    price: 90,
    inStock: true,
    stock: 50,
  },
  {
    title: "Pottery Vase",
    desc: "Handcrafted pottery vase with a unique texture. Each piece is slightly different.",
    img: "/assets/images/product-6.jpg",
    categories: ["vases", "decoration"],
    price: 60,
    inStock: true,
    stock: 50,
  },
  {
    title: "Rose Holdback",
    desc: "Vintage style metal curtain holdbacks. Sold as a pair.",
    img: "/assets/images/product-7.jpg",
    categories: ["decoration", "home decor"],
    price: 24,
    inStock: true,
    stock: 50,
  },
  {
    title: "Table Lamp",
    desc: "Modern table lamp with a soft light. Ideal for bedside or workspace.",
    img: "/assets/images/product-8.jpg",
    categories: ["lighting", "home decor"],
    price: 240,
    inStock: true,
    stock: 50,
  },
];

const seedDB = async () => {
  try {
    console.log("Connected to PostgreSQL for seeding...");

    // Idempotent upsert by unique title: re-running the seed never breaks
    // order_items foreign keys and never duplicates products.
    const conflictClause = `
      ON CONFLICT (title) DO UPDATE SET
        "desc" = EXCLUDED."desc",
        img = EXCLUDED.img,
        categories = EXCLUDED.categories,
        price = EXCLUDED.price,
        in_stock = EXCLUDED.in_stock,
        stock = EXCLUDED.stock,
        updated_at = now()
    `;

    for (const p of initialProducts) {
      await pool.query(
        `INSERT INTO products (id, title, "desc", img, categories, price, in_stock, stock)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ${conflictClause}`,
        [
          newId(),
          p.title,
          p.desc,
          p.img,
          p.categories,
          p.price,
          p.inStock,
          p.stock,
        ],
      );
    }
    console.log("Initial products seeded successfully!");
  } catch (err) {
    console.error("Error seeding database:", err);
    process.exitCode = 1;
  } finally {
    await pool.end();
    console.log("Connection closed.");
  }
};

seedDB();
