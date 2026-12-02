const orders = require("../db/orders");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

// Create payment intent
const createPaymentIntent = async (req, res) => {
  try {
    const { amount } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: "Invalid amount" });
    }

    // Create a PaymentIntent with the order amount and currency
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100), // Convert to cents
      currency: "usd",
      automatic_payment_methods: {
        enabled: true,
      },
      metadata: {
        userId: req.body.userId || "guest",
      },
    });

    res.status(200).json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
    });
  } catch (error) {
    console.error("Stripe error:", error);
    res.status(500).json({ error: error.message });
  }
};

// Confirm payment and create order
const confirmPayment = async (req, res) => {
  try {
    const { paymentIntentId, orderData } = req.body;

    // Retrieve the payment intent to confirm it's paid
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    if (paymentIntent.status !== "succeeded") {
      return res.status(400).json({ error: "Payment not successful" });
    }

    // Create order with payment information.
    // Le montant est recalculé côté serveur (orderData.amount est ignoré).
    const savedOrder = await orders.create({
      userId: orderData.userId,
      products: orderData.products || [],
      address: orderData.address,
      status: "paid",
      paymentMethod: "stripe",
      paymentId: paymentIntentId,
      paidAt: new Date(),
      idempotencyKey: orderData.idempotencyKey,
    });

    // Send confirmation email
    const sendEmail = require("../utils/sendEmail");
    if (orderData.address && orderData.address.email) {
      try {
        const orderId = savedOrder._id;
        const totalAmount = savedOrder.amount;
        const recipientEmail = orderData.address.email;
        const recipientName = `${orderData.address.firstName} ${orderData.address.lastName}`;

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
                <p><strong>Mode de paiement :</strong> Carte bancaire (Stripe)</p>
                <p><strong>ID de paiement :</strong> ${paymentIntentId}</p>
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
  } catch (error) {
    console.error("Payment confirmation error:", error);
    res.status(error.statusCode || 500).json({ error: error.message });
  }
};

module.exports = {
  createPaymentIntent,
  confirmPayment,
};
