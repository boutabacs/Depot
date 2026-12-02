const products = require("../db/products");

// create
const createProduct = async (req, res) => {
  try {
    const savedProduct = await products.createProduct(req.body);
    res.status(200).json(savedProduct);
  } catch (err) {
    res.status(500).json(err);
  }
};

// update
const updateProduct = async (req, res) => {
  try {
    const updatedProduct = await products.updateProduct(req.params.id, req.body);
    if (!updatedProduct) return res.status(404).json("Product not found!");
    res.status(200).json(updatedProduct);
  } catch (err) {
    res.status(500).json(err);
  }
};

// delete
const deleteProduct = async (req, res) => {
  try {
    await products.removeProduct(req.params.id);
    res.status(200).json("Product has been deleted...");
  } catch (err) {
    res.status(500).json(err);
  }
};

// get single product
const getProduct = async (req, res) => {
  try {
    const product = await products.findProductById(req.params.id);
    res.status(200).json(product);
  } catch (err) {
    res.status(500).json(err);
  }
};

// get all products (supports ?new, ?category, ?search)
const getAllProducts = async (req, res) => {
  const qNew = req.query.new;
  const qCategory = req.query.category;
  const qSearch = req.query.search;
  try {
    const list = await products.queryProducts({
      isNew: qNew,
      category: qCategory,
      search: qSearch,
    });
    res.status(200).json(list);
  } catch (err) {
    res.status(500).json(err);
  }
};

module.exports = {
  createProduct,
  updateProduct,
  deleteProduct,
  getProduct,
  getAllProducts,
};
