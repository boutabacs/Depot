const router = require('express').Router();
const { createPaymentIntent, confirmPayment } = require('../controllers/stripe.controller');

// Create payment intent
router.post('/create-payment-intent', createPaymentIntent);

// Confirm payment and create order
router.post('/confirm-payment', confirmPayment);

module.exports = router;
