import React from "react";
import { Link, useLocation } from "react-router-dom";
import { BiCheckCircle, BiDownload } from "react-icons/bi";
import Footer from "../components/Footer";
import { userRequest } from "../api/axios";

const OrderSuccess = () => {
  const location = useLocation();
  const order = location.state?.order;

  const handleDownloadInvoice = async () => {
    if (!order) return;
    try {
      const response = await userRequest.get(`/order/invoice/${order._id}`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `invoice-${order._id}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      console.error("Failed to download invoice:", err);
      alert("Failed to download invoice. Please try again later.");
    }
  };

  return (
    <div className="bg-white min-h-screen">
      {/* Banner */}
      <div className="relative h-[300px] md:h-[400px] w-full overflow-hidden">
        <img
          src="/assets/images/cart.jpg"
          alt="Success Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center px-4">
            Order Success
          </h1>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-20 text-center">
        <div className="flex justify-center mb-8">
          <div className="bg-green-50 p-4 rounded-full">
            <BiCheckCircle className="w-16 h-16 text-green-500" />
          </div>
        </div>

        <h2 className="text-3xl font-bold tracking-widest Catamaran uppercase mb-4">
          Thank you for your order!
        </h2>
        <p className="text-gray-500 Catamaran font-light mb-12 max-w-lg mx-auto leading-relaxed">
          Your order has been placed successfully. We've sent a confirmation
          email to your inbox. You can track your order status in your account
          dashboard.
        </p>

        {order && (
          <div className="bg-gray-50 border border-gray-100 p-8 mb-12 text-left max-w-2xl mx-auto">
            <div className="flex justify-between items-center mb-6 border-b border-gray-200 pb-4">
              <h3 className="text-sm font-bold tracking-widest Catamaran uppercase">
                Order Details
              </h3>
              <button
                onClick={handleDownloadInvoice}
                className="flex items-center gap-2 text-[10px] font-bold tracking-widest uppercase hover:text-gray-500 transition-colors"
              >
                <BiDownload className="text-lg" />
                Download Invoice
              </button>
            </div>
            <div className="space-y-4">
              <div className="flex justify-between text-xs tracking-widest Catamaran uppercase">
                <span className="text-gray-400">Order ID:</span>
                <span className="font-bold">#{order._id}</span>
              </div>
              <div className="flex justify-between text-xs tracking-widest Catamaran uppercase">
                <span className="text-gray-400">Total Amount:</span>
                <span className="font-bold">${order.amount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-xs tracking-widest Catamaran uppercase">
                <span className="text-gray-400">Payment Method:</span>
                <span className="font-bold">
                  {order.paymentMethod === "stripe"
                    ? "Credit/Debit Card (Stripe)"
                    : "Cash on Delivery"}
                </span>
              </div>
              <div className="flex justify-between text-xs tracking-widest Catamaran uppercase">
                <span className="text-gray-400">Status:</span>
                <span className="font-bold text-green-600">
                  {order.status || "Pending"}
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row justify-center gap-6">
          <Link
            to="/shop"
            className="bg-black text-white px-10 py-5 text-[10px] font-bold tracking-[0.2em] Catamaran uppercase hover:bg-gray-900 transition-colors"
          >
            Continue Shopping
          </Link>
          <Link
            to="/my-account"
            className="border border-black text-black px-10 py-5 text-[10px] font-bold tracking-[0.2em] Catamaran uppercase hover:bg-black hover:text-white transition-all"
          >
            View My Orders
          </Link>
        </div>
      </div>

      <Footer variant="black" />
    </div>
  );
};

export default OrderSuccess;
