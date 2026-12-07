const orders = require("../db/orders");
const users = require("../db/users");
const products = require("../db/products");
const sendEmail = require("../utils/sendEmail");
const { generateInvoice } = require("../utils/invoiceGenerator");

// create
const createOrder = async (req, res) => {
  try {
    // Le montant n'est JAMAIS repris de la requête : il est recalculé côté
    // serveur à partir des prix en base (voir db/orders.create).
    const savedOrder = await orders.create({
      userId: req.body.userId,
      products: req.body.products || [],
      address: req.body.address,
      // Une commande COD démarre toujours en attente : le statut est piloté
      // uniquement par l'admin (et le paiement par le flux Stripe dédié).
      status: "pending",
      paymentMethod: req.body.paymentMethod,
      idempotencyKey: req.body.idempotencyKey,
    });

    // Send confirmation email if email is provided in the address object
    if (req.body.address && req.body.address.email) {
      try {
        const orderId = savedOrder._id;
        const totalAmount = savedOrder.amount;
        const recipientEmail = req.body.address.email;
        const recipientName = `${req.body.address.firstName} ${req.body.address.lastName}`;

        await sendEmail({
          email: recipientEmail,
          subject: `Confirmation de commande - DEPOT Store #${orderId}`,
          html: `
            <div style="font-family: 'Catamaran', sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee;">
              <h1 style="text-align: center; color: #000; letter-spacing: 0.2em; text-transform: uppercase;">Merci pour votre commande !</h1>
              <p>Bonjour ${recipientName},</p>
              <p>Nous avons bien reçu votre commande <strong>#${orderId}</strong> et nous la préparons actuellement.</p>
              <div style="background-color: #f9f9f9; padding: 15px; margin: 20px 0;">
                <h3 style="margin-top: 0; text-transform: uppercase; font-size: 14px;">Récapitulatif de la commande :</h3>
                <p style="margin-bottom: 0;"><strong>Montant total :</strong> ${totalAmount.toFixed(2)} $</p>
                <p><strong>Mode de paiement :</strong> Paiement à la livraison</p>
              </div>
              <p>Vous recevrez un nouvel email dès que votre colis sera en route.</p>
              <p style="margin-top: 40px; font-size: 12px; color: #999;">Si vous avez des questions, n'hésitez pas à nous contacter.</p>
              <p style="font-size: 12px; color: #999;">L'équipe DEPOT Store</p>
            </div>
          `,
        });
        console.log("Confirmation email sent successfully to:", recipientEmail);
      } catch (emailErr) {
        console.error("Failed to send confirmation email:", emailErr);
      }
    }

    res.status(200).json(savedOrder);
  } catch (err) {
    // 400 (panier invalide), 409 (stock insuffisant), 500 (autre erreur).
    res.status(err.statusCode || 500).json({ error: err.message });
  }
};

// Cycle de vie simplifié côté admin (le paiement est tracé séparément).
const ADMIN_STATUSES = ["pending", "delivered", "cancelled"];

// update
const updateOrder = async (req, res) => {
  try {
    if (
      req.body.status !== undefined &&
      !ADMIN_STATUSES.includes(req.body.status)
    ) {
      return res.status(400).json({
        error:
          "Statut invalide. Valeurs autorisées : pending, delivered, cancelled.",
      });
    }
    const updatedOrder = await orders.update(req.params.id, req.body);
    if (!updatedOrder) return res.status(404).json("Order not found!");
    res.status(200).json(updatedOrder);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
};

// Un client peut annuler sa propre commande tant qu'elle n'est pas en cours
// de préparation. L'annulation libère la réservation de stock.
const CANCELABLE_STATUSES = ["pending", "paid"];

const cancelOrder = async (req, res) => {
  try {
    const order = await orders.findById(req.params.id);
    if (!order) return res.status(404).json({ error: "Order not found!" });

    const isOwner = String(order.userId) === String(req.user.id);
    if (!isOwner && !req.user.isAdmin) {
      return res
        .status(403)
        .json({ error: "Vous ne pouvez pas annuler cette commande." });
    }

    // Rejeu : la commande est déjà annulée, on renvoie son état.
    if (order.status === "cancelled") return res.status(200).json(order);

    if (!CANCELABLE_STATUSES.includes(order.status)) {
      return res.status(409).json({
        error:
          "Cette commande ne peut plus être annulée (déjà en préparation ou expédiée).",
      });
    }

    // Commande déjà payée par carte : remboursement automatique avant
    // d'annuler. Si Stripe refuse, on ne libère pas le stock.
    if (order.paidAt && order.paymentMethod === "stripe" && order.paymentId) {
      try {
        const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
        await stripe.refunds.create({ payment_intent: order.paymentId });
      } catch (stripeErr) {
        console.error("Refund error:", stripeErr);
        return res.status(502).json({
          error:
            "Le remboursement a échoué. Veuillez contacter le support pour annuler cette commande.",
        });
      }
    }

    const updatedOrder = await orders.update(order._id, {
      status: "cancelled",
    });
    res.status(200).json(updatedOrder);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
};

// delete
const deleteOrder = async (req, res) => {
  try {
    await orders.remove(req.params.id);
    res.status(200).json("Order has been deleted...");
  } catch (err) {
    res.status(500).json(err);
  }
};

const getUserOrders = async (req, res) => {
  try {
    const list = await orders.findByUser(req.params.userId);
    res.status(200).json(list);
  } catch (err) {
    res.status(500).json(err);
  }
};

const getAllOrders = async (req, res) => {
  try {
    console.log("Fetching all orders...");
    const list = await orders.findAll();
    console.log(`Found ${list.length} orders`);
    res.status(200).json(list);
  } catch (err) {
    console.error("Error in getAllOrders:", err);
    res.status(500).json(err);
  }
};

const getMonthlyIncome = async (req, res) => {
  try {
    const income = await orders.getMonthlyIncome();
    res.status(200).json(income);
  } catch (err) {
    res.status(500).json(err);
  }
};

const downloadInvoice = async (req, res) => {
  try {
    const order = await orders.findById(req.params.id);
    if (!order) return res.status(404).json("Order not found!");

    const user = await users.findById(order.userId);
    if (!user) return res.status(404).json("User not found!");

    // Get products with details
    const productsWithDetails = await Promise.all(
      (order.products || []).map(async (item) => {
        const product = await products.findProductById(item.productId);
        return {
          title: product ? product.title : "Unknown Product",
          price: product ? product.price : 0,
          quantity: item.quantity,
        };
      }),
    );

    const pdfBuffer = await generateInvoice(order, user, productsWithDetails);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=invoice-${order._id}.pdf`,
    );
    res.send(pdfBuffer);
  } catch (err) {
    console.error("Invoice generation error:", err);
    res.status(500).json(err);
  }
};

module.exports = {
  createOrder,
  updateOrder,
  cancelOrder,
  deleteOrder,
  getUserOrders,
  getAllOrders,
  getMonthlyIncome,
  downloadInvoice,
};
