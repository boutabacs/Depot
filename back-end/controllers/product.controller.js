const products = require("../db/products");

// create
// Remonte une erreur lisible pour les violations de contraintes de stock.
const sendProductError = (res, err) => {
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  // Titre déjà utilisé : contrainte UNIQUE products_title_key.
  // Sans ce mapping, l'API renvoyait un objet d'erreur PostgreSQL brut en 500,
  // ce qui ressemblait à un problème de droits d'écriture côté interface.
  if (err.code === "23505") {
    return res.status(409).json({
      error:
        "Un produit portant ce titre existe déjà. Choisissez un autre titre.",
    });
  }
  if (err.code === "23514") {
    return res.status(409).json({
      error:
        "Stock invalide : il ne peut pas être négatif ni inférieur aux quantités déjà réservées.",
    });
  }
  // Produit encore référencé par des lignes de commande (order_items) :
  // la suppression est refusée VOLONTAIREMENT pour préserver l'historique
  // des commandes (contrainte order_items_product_id_fkey).
  if (err.code === "23503") {
    return res.status(409).json({
      error:
        "Ce produit est utilisé dans une ou plusieurs commandes : sa suppression effacerait l'historique. Archivez-le ou supprimez d'abord les commandes concernées.",
    });
  }
  res.status(500).json(err);
};

const createProduct = async (req, res) => {
  try {
    const savedProduct = await products.createProduct(req.body);
    res.status(200).json(savedProduct);
  } catch (err) {
    sendProductError(res, err);
  }
};

// update
const updateProduct = async (req, res) => {
  try {
    const updatedProduct = await products.updateProduct(req.params.id, req.body);
    if (!updatedProduct) return res.status(404).json("Product not found!");
    res.status(200).json(updatedProduct);
  } catch (err) {
    sendProductError(res, err);
  }
};

// delete
const deleteProduct = async (req, res) => {
  try {
    const deleted = await products.removeProduct(req.params.id);
    if (!deleted) return res.status(404).json({ error: "Produit introuvable." });
    res.status(200).json("Product has been deleted...");
  } catch (err) {
    sendProductError(res, err);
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
