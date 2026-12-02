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
      status: req.body.status,
      paymentMethod: req.body.paymentMethod,
      paymentId: req.body.paymentId,
      paidAt: req.body.paidAt,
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

// update
const updateOrder = async (req, res) => {
  try {
    const updatedOrder = await orders.update(req.params.id, req.body);
    if (!updatedOrder) return res.status(404).json("Order not found!");
    res.status(200).json(updatedOrder);
  } catch (err) {
    res.status(500).json(err);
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
  deleteOrder,
  getUserOrders,
  getAllOrders,
  getMonthlyIncome,
  downloadInvoice,
};
