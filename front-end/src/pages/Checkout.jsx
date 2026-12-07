import React, { useContext, useState } from "react";
import { BiChevronDown } from "react-icons/bi";
import { useNavigate } from "react-router-dom";
import Footer from "../components/Footer";
import { CartContext } from "../context/CartContext";
import { userRequest } from "../api/axios";
import StripePayment from "../components/StripePayment";

const Checkout = () => {
  const { cartItems, cartTotal, clearCart } = useContext(CartContext);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [clientSecret, setClientSecret] = useState("");
  // Montant recalculé par le serveur (source de vérité pour Stripe).
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    address: "",
    city: "",
    country: "Algeria",
    phone: "",
    email: "",
  });

  const user = JSON.parse(localStorage.getItem("user"));

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const createPaymentIntent = async () => {
    try {
      // Le backend réserve le stock et recalcule le montant : on ne lui
      // envoie jamais le total affiché, seulement les lignes du panier.
      const response = await userRequest.post(
        "/stripe/create-payment-intent",
        {
          products: cartItems.map((item) => ({
            productId: item._id,
            quantity: item.quantity,
          })),
          address: formData,
          userId: user?._id,
          idempotencyKey:
            typeof crypto !== "undefined" && crypto.randomUUID
              ? crypto.randomUUID()
              : `stripe-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        },
      );
      setClientSecret(response.data.clientSecret);
      setPaymentAmount(response.data.amount ?? cartTotal);
      return response.data;
    } catch (error) {
      console.error("Error creating payment intent:", error);
      throw error;
    }
  };

  const errorMessage = (err, fallback) =>
    err?.response?.data?.error || fallback;

  const handlePlaceOrder = async (e) => {
    if (e) e.preventDefault();
    if (!user) {
      alert("Please login to place an order");
      return;
    }

    if (cartItems.length === 0) {
      alert("Your cart is empty");
      return;
    }

    // Validate form
    const requiredFields = [
      "firstName",
      "lastName",
      "address",
      "city",
      "phone",
      "email",
    ];
    const isFormValid = requiredFields.every(
      (field) => formData[field].trim() !== "",
    );

    if (!isFormValid) {
      alert("Please fill in all required fields");
      return;
    }

    if (paymentMethod === "stripe") {
      // Create payment intent for Stripe
      setLoading(true);
      try {
        await createPaymentIntent();
      } catch (error) {
        alert(
          errorMessage(
            error,
            "Failed to initialize payment. Please try again.",
          ),
        );
        setLoading(false);
      }
    } else {
      // Process cash on delivery order
      processCashOrder();
    }
  };

  const processCashOrder = async () => {
    setLoading(true);
    try {
      const orderData = {
        userId: user._id,
        products: cartItems.map((item) => ({
          productId: item._id,
          quantity: item.quantity,
        })),
        amount: cartTotal,
        address: formData,
        paymentMethod: "cash",
      };

      const res = await userRequest.post("/order", orderData);
      clearCart();
      navigate("/order-success", { state: { order: res.data } });
    } catch (err) {
      console.error("Error placing order:", err);
      alert(errorMessage(err, "Failed to place order. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  const handleStripePaymentSuccess = async (paymentIntent) => {
    try {
      // La commande a été créée (et le stock réservé) par
      // create-payment-intent : il ne reste qu'à confirmer le paiement.
      const res = await userRequest.post("/stripe/confirm-payment", {
        paymentIntentId: paymentIntent.id,
      });

      clearCart();
      navigate("/order-success", { state: { order: res.data } });
    } catch (error) {
      console.error("Error confirming payment:", error);
      alert(
        "Payment successful but order creation failed. Please contact support.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white">
      {/* banner */}
      <div className="relative h-[300] md:h-[400] w-full overflow-hidden">
        <img
          src="/assets/images/cart.jpg"
          alt="Checkout Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center">
            Checkout
          </h1>
        </div>
      </div>

      {/* main*/}
      <div className="px-6 md:px-20 py-20">
        {!user && (
          <div className="border border-gray-100 p-6 flex justify-between items-center text-xs text-gray-400 Catamaran font-light mb-16">
            <span>Returning customer? Please login to continue.</span>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-20">
          {/* Left */}
          <div className="flex-1">
            <h2 className="text-xl font-bold tracking-widest Catamaran uppercase mb-10 text-black">
              Billing Details
            </h2>

            <form onSubmit={handlePlaceOrder} className="flex flex-col gap-8">
              <div className="flex flex-col md:flex-row gap-8">
                <div className="flex-1 flex flex-col gap-3">
                  <label className="text-[10] font-bold tracking-widest Catamaran uppercase">
                    First name <span className="text-gray-400">*</span>
                  </label>
                  <input
                    type="text"
                    name="firstName"
                    required
                    onChange={handleChange}
                    className="border border-gray-100 h-12 px-4 focus:outline-none focus:border-gray-300 transition-colors"
                  />
                </div>
                <div className="flex-1 flex flex-col gap-3">
                  <label className="text-[10] font-bold tracking-widest Catamaran uppercase">
                    Last name <span className="text-gray-400">*</span>
                  </label>
                  <input
                    type="text"
                    name="lastName"
                    required
                    onChange={handleChange}
                    className="border border-gray-100 h-12 px-4 focus:outline-none focus:border-gray-300 transition-colors"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <label className="text-[10] font-bold tracking-widest Catamaran uppercase">
                  Country / Region <span className="text-gray-400">*</span>
                </label>
                <div className="relative">
                  <select
                    name="country"
                    onChange={handleChange}
                    className="w-full border border-gray-100 h-12 px-4 appearance-none focus:outline-none focus:border-gray-300 transition-colors text-xs text-gray-400 Catamaran font-light"
                  >
                    <option>Algeria</option>
                    <option>France</option>
                    <option>USA</option>
                  </select>
                  <BiChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-lg text-gray-400 pointer-events-none" />
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <label className="text-[10] font-bold tracking-widest Catamaran uppercase">
                  Street address <span className="text-gray-400">*</span>
                </label>
                <input
                  type="text"
                  name="address"
                  required
                  placeholder="House number and street name"
                  onChange={handleChange}
                  className="border border-gray-100 h-12 px-4 focus:outline-none focus:border-gray-300 transition-colors text-xs Catamaran font-light"
                />
              </div>

              <div className="flex flex-col gap-3">
                <label className="text-[10] font-bold tracking-widest Catamaran uppercase">
                  Town / City <span className="text-gray-400">*</span>
                </label>
                <input
                  type="text"
                  name="city"
                  required
                  onChange={handleChange}
                  className="border border-gray-100 h-12 px-4 focus:outline-none focus:border-gray-300 transition-colors text-xs Catamaran font-light"
                />
              </div>

              <div className="flex flex-col md:flex-row gap-8">
                <div className="flex-1 flex flex-col gap-3">
                  <label className="text-[10] font-bold tracking-widest Catamaran uppercase">
                    Phone <span className="text-gray-400">*</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    required
                    onChange={handleChange}
                    className="border border-gray-100 h-12 px-4 focus:outline-none focus:border-gray-300 transition-colors"
                  />
                </div>
                <div className="flex-1 flex flex-col gap-3">
                  <label className="text-[10] font-bold tracking-widest Catamaran uppercase">
                    Email address <span className="text-gray-400">*</span>
                  </label>
                  <input
                    type="email"
                    name="email"
                    required
                    onChange={handleChange}
                    className="border border-gray-100 h-12 px-4 focus:outline-none focus:border-gray-300 transition-colors"
                  />
                </div>
              </div>
            </form>
          </div>

          {/* Right*/}
          <div className="w-full lg:w-md">
            <div className="border-2 border-black p-10 flex flex-col gap-8">
              <h3 className="text-xl font-bold tracking-widest Catamaran uppercase text-black">
                Your Order
              </h3>

              <div className="flex flex-col gap-6">
                <div className="flex justify-between text-[10] font-bold tracking-widest Catamaran uppercase border-b border-gray-100 pb-4">
                  <span>Product</span>
                  <span>Subtotal</span>
                </div>

                {cartItems.map((item) => (
                  <div
                    key={item._id}
                    className="flex justify-between text-xs text-gray-400 Catamaran font-light"
                  >
                    <span>
                      {item.title} x {item.quantity}
                    </span>
                    <span className="text-black font-medium">
                      ${(item.price * item.quantity).toFixed(2)}
                    </span>
                  </div>
                ))}

                <div className="flex justify-between text-xs font-bold tracking-widest Catamaran uppercase border-t border-gray-100 pt-6">
                  <span>Subtotal</span>
                  <span className="text-black">${cartTotal.toFixed(2)}</span>
                </div>

                <div className="flex justify-between text-lg font-bold tracking-widest Catamaran uppercase pt-4">
                  <span>Total</span>
                  <span className="text-black">${cartTotal.toFixed(2)}</span>
                </div>
              </div>

              <div className="space-y-4 mt-6">
                <div className="border border-gray-200 p-4">
                  <h4 className="text-sm font-bold tracking-widest Catamaran uppercase mb-4">
                    Payment Method
                  </h4>

                  <div className="space-y-3">
                    <label className="flex items-center cursor-pointer">
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="cash"
                        checked={paymentMethod === "cash"}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="mr-3"
                      />
                      <span className="text-sm text-gray-700">
                        Cash on Delivery
                      </span>
                    </label>

                    <label className="flex items-center cursor-pointer">
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="stripe"
                        checked={paymentMethod === "stripe"}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="mr-3"
                      />
                      <span className="text-sm text-gray-700">
                        Credit/Debit Card (Stripe)
                      </span>
                    </label>
                  </div>
                </div>

                {paymentMethod === "cash" && (
                  <div className="bg-[#F9F9F9] p-6">
                    <p className="text-[10px] text-gray-400 leading-relaxed Catamaran font-light">
                      Cash on delivery. Pay with cash upon delivery.
                    </p>
                  </div>
                )}

                {paymentMethod === "stripe" && clientSecret && (
                  <StripePayment
                    amount={paymentAmount || cartTotal}
                    clientSecret={clientSecret}
                    onPaymentSuccess={handleStripePaymentSuccess}
                  />
                )}
              </div>

              {!clientSecret && (
                <button
                  onClick={handlePlaceOrder}
                  disabled={loading || cartItems.length === 0}
                  className="bg-black text-white w-full py-5 text-[10px] font-bold tracking-widest Catamaran uppercase hover:bg-gray-900 transition-colors mt-4 disabled:bg-gray-400 disabled:cursor-not-allowed"
                >
                  {loading
                    ? "Processing..."
                    : paymentMethod === "stripe"
                      ? "Continue to Payment"
                      : "Place Order"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      <Footer variant="black" />
    </div>
  );
};

export default Checkout;
