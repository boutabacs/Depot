const mongoose = require("mongoose");
const dotenv = require("dotenv");
const Product = require("./models/Product");

dotenv.config();

const products = [
  {
    title: "Panier en osier naturel",
    desc: "Grand panier en osier tressé à la main, parfait pour ranger vos couvertures ou magazines.",
    img: "/assets/images/product-1.jpg",
    categories: ["home decor", "storage"],
    size: ["S", "M", "L"],
    color: ["Naturel", "Blanc"],
    price: 89,
    inStock: true,
  },
  {
    title: "Vase en céramique moderne",
    desc: "Vase minimaliste en céramique émaillée, disponible en plusieurs couleurs.",
    img: "/assets/images/product-2.jpg",
    categories: ["vases", "decoration"],
    size: ["M", "L"],
    color: ["Bleu", "Beige", "Vert"],
    price: 125,
    inStock: true,
  },
  {
    title: "Lampe de table en bois",
    desc: "Lampe de table avec base en bois massif et abat-jour en lin, lumière douce et chaleureuse.",
    img: "/assets/images/product-3.jpg",
    categories: ["lighting", "home decor"],
    size: ["Unique"],
    color: ["Noyer", "Chêne"],
    price: 199,
    inStock: true,
  },
  {
    title: "Coussin en laine bouclée",
    desc: "Coussin doux et moelleux en laine bouclée, idéal pour le canapé ou le lit.",
    img: "/assets/images/product-4.jpg",
    categories: ["textiles", "home decor"],
    size: ["40x40cm", "50x50cm"],
    color: ["Camel", "Écru", "Gris"],
    price: 65,
    inStock: true,
  },
  {
    title: "Miroir rond en rotin",
    desc: "Miroir décoratif avec cadre en rotin tressé, parfait pour l'entrée ou la chambre.",
    img: "/assets/images/product-5.jpg",
    categories: ["mirrors", "decoration"],
    size: ["50cm", "70cm"],
    color: ["Naturel"],
    price: 159,
    inStock: true,
  },
  {
    title: "Set de 4 coupes en verre",
    desc: "Coupes en verre soufflé à la bouche, avec un design vintage unique.",
    img: "/assets/images/product-6.jpg",
    categories: ["tableware", "kitchen"],
    size: ["300ml"],
    color: ["Transparent", "Ambré", "Bleu"],
    price: 49,
    inStock: true,
  },
  {
    title: "Porte-manteau mural",
    desc: "Porte-manteau en métal et bois, design scandinave élégant.",
    img: "/assets/images/product-7.jpg",
    categories: ["storage", "basics"],
    size: ["5 crochets", "7 crochets"],
    color: ["Noir", "Blanc"],
    price: 79,
    inStock: true,
  },
  {
    title: "Tapis en jute naturel",
    desc: "Tapis tissé à la main en jute, résistant et écologique.",
    img: "/assets/images/product-8.jpg",
    categories: ["rugs", "home decor"],
    size: ["120x170cm", "160x230cm", "200x300cm"],
    color: ["Naturel"],
    price: 249,
    inStock: true,
  },
  {
    title: "Plante artificielle Pothos",
    desc: "Plante artificielle réaliste, idéale pour les personnes sans main verte !",
    img: "/assets/images/product-1.jpg",
    categories: ["plants", "decoration"],
    size: ["45cm", "65cm"],
    color: ["Vert"],
    price: 59,
    inStock: true,
  },
  {
    title: "Bougie parfumée Santal",
    desc: "Bougie en cire végétale, parfum santal et bois de cèdre, 60h de combustion.",
    img: "/assets/images/product-2.jpg",
    categories: ["candles", "home decor"],
    size: ["200g", "400g"],
    color: ["Beige"],
    price: 32,
    inStock: true,
  },
];

const seedProducts = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to MongoDB for product seeding...");

    console.log("\nAdding 10 products to database...\n");

    for (const product of products) {
      try {
        const existingProduct = await Product.findOne({ title: product.title });
        if (existingProduct) {
          console.log(`✓ Product "${product.title}" already exists, skipping...`);
        } else {
          const newProduct = new Product(product);
          await newProduct.save();
          console.log(`✓ Added: ${product.title} - ${product.price}€`);
        }
      } catch (err) {
        if (err.code === 11000) {
          console.log(`⚠ Product "${product.title}" already exists (duplicate key), skipping...`);
        } else {
          console.error(`✗ Error adding "${product.title}":`, err.message);
        }
      }
    }

    console.log("\n========================================");
    console.log("Product seeding completed!");
    console.log("========================================");

    const totalProducts = await Product.countDocuments();
    console.log(`\nTotal products in database: ${totalProducts}`);

    mongoose.connection.close();
    console.log("\nConnection closed.");
  } catch (err) {
    console.error("Error seeding products:", err);
    process.exit(1);
  }
};

seedProducts();
