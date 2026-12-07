const orders = require("../db/orders");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

const RESERVATION_TTL_MINUTES = 15;

// Create payment intent
// La commande est créée AVANT le paiement pour réserver le stock pendant
// que le client saisit sa carte. Si le paiement n'aboutit pas, la
// réservation expire automatiquement (15 min) et le stock est libéré.
const createPaymentIntent = async (req, res) => {
  try {
    const { products, address, userId, idempotencyKey } = req.body;

    if (!userId) {
      return res.status(400).json({ error: "Utilisateur requis." });
    }
    if (!Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ error: "Le panier est vide." });
    }

    // 1. Réserver le stock + créer la commande en attente de paiement.
    const order = await orders.create({
      userId,
      products,
      address,
      status: "pending",
      paymentMethod: "stripe",
      idempotencyKey,
      reservationExpiresAt: new Date(
        Date.now() + RESERVATION_TTL_MINUTES * 60 * 1000,
      ),
    });

    if (order.paidAt) {
      return res.status(409).json({ error: "Cette commande est déjà payée." });
    }

    // 2. Créer l'intent avec le montant recalculé côté serveur (jamais celui
    //    envoyé par le client).
    let paymentIntent;
    try {
      paymentIntent = await stripe.paymentIntents.create({
        amount: Math.round(order.amount * 100), // cents
        currency: "usd",
        automatic_payment_methods: { enabled: true },
        metadata: {
          userId: userId || "guest",
          orderId: order._id,
        },
      });
    } catch (stripeError) {
      // Le prestataire refuse : on annule la commande pour ne pas bloquer
      // le stock pendant 15 minutes.
      await orders.remove(order._id).catch(() => {});
      throw stripeError;
    }

    res.status(200).json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      orderId: order._id,
      amount: order.amount,
    });
  } catch (error) {
    console.error("Stripe error:", error);
    res.status(error.statusCode || 500).json({ error: error.message });
  }
};

// Confirm payment and finalize the pre-created order.
const confirmPayment = async (req, res) => {
  try {
    const { paymentIntentId, orderId } = req.body;
    if (!paymentIntentId) {
      return res.status(400).json({ error: "paymentIntentId requis." });
    }

    // Retrieve the payment intent to confirm it's paid
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    if (paymentIntent.status !== "succeeded") {
      return res.status(400).json({ error: "Payment not successful" });
    }

    // L'identifiant de commande vient des métadonnées Stripe (source de
    // vérité) ; le corps de requête n'est qu'un repli.
    const targetOrderId = paymentIntent.metadata?.orderId || orderId;
    if (!targetOrderId) {
      return res
        .status(400)
        .json({ error: "Commande introuvable pour ce paiement." });
    }

    const existing = await orders.findById(targetOrderId);
    if (!existing) return res.status(404).json({ error: "Order not found!" });

    // Le montant payé doit correspondre au montant recalculé côté serveur.
    if (Math.round(existing.amount * 100) !== paymentIntent.amount) {
      return res
        .status(409)
        .json({ error: "Le montant payé ne correspond pas à la commande." });
    }

    // Idempotent : un rejeu de confirmation ne change plus rien.
    const alreadyFinalized =
      existing.paidAt != null && existing.paymentId === paymentIntentId;

    const savedOrder = alreadyFinalized
      ? existing
      : await orders.update(targetOrderId, {
          // Le statut reste "pending" (en attente de livraison) : le
          // paiement est tracé par paid_at / paymentId.
          status: "pending",
          paymentMethod: "stripe",
          paymentId: paymentIntentId,
          paidAt: new Date(),
        });

    // Send confirmation email
    const sendEmail = require("../utils/sendEmail");
    if (!alreadyFinalized && savedOrder.address && savedOrder.address.email) {
      try {
        const orderRef = savedOrder._id;
        const totalAmount = savedOrder.amount;
        const recipientEmail = savedOrder.address.email;
        const recipientName = `${savedOrder.address.firstName} ${savedOrder.address.lastName}`;

        await sendEmail({
          email: recipientEmail,
          subject: `Confirmation de commande - DEPOT Store #${orderRef}`,
          html: `
            <div style="font-family: 'Catamaran', sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee;">
              <h1 style="text-align: center; color: #000; letter-spacing: 0.2em; text-transform: uppercase;">Merci pour votre commande !</h1>
              <p>Bonjour ${recipientName},</p>
              <p>Nous avons bien reçu votre commande <strong>#${orderRef}</strong> et nous la préparons actuellement.</p>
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
