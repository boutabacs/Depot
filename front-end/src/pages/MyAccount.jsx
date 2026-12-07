import React, { useState, useEffect, useContext } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BiUserCircle, BiLogOut, BiDownload } from "react-icons/bi";
import Footer from "../components/Footer";
import { userRequest } from "../api/axios";
import { AuthContext } from "../context/AuthContext";

const MyAccount = () => {
  const navigate = useNavigate();
  const { user, logout } = useContext(AuthContext);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);

  // Annulable tant que la commande n'est pas en préparation/expédition.
  const canCancel = (order) => ["pending", "paid"].includes(order.status);

  const handleCancelOrder = async (order) => {
    if (!canCancel(order)) return;
    if (
      !window.confirm(
        `Voulez-vous vraiment annuler la commande #${order._id.slice(-6)} ?`,
      )
    ) {
      return;
    }
    setCancellingId(order._id);
    try {
      const res = await userRequest.put(`/order/${order._id}/cancel`);
      setOrders((prev) =>
        prev.map((o) => (o._id === order._id ? res.data : o)),
      );
    } catch (err) {
      console.error("Error cancelling order:", err);
      alert(
        err.response?.data?.error ||
          "Impossible d'annuler cette commande. Veuillez réessayer.",
      );
    } finally {
      setCancellingId(null);
    }
  };

  const handleDownloadInvoice = async (orderId) => {
    try {
      const response = await userRequest.get(`/order/invoice/${orderId}`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `invoice-${orderId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      console.error("Failed to download invoice:", err);
      alert("Failed to download invoice. Please try again later.");
    }
  };

  useEffect(() => {
    if (user?._id) {
      const fetchOrders = async () => {
        setLoading(true);
        try {
          const res = await userRequest.get(`/order/find/${user._id}`);
          setOrders(res.data);
        } catch (err) {
          console.error("Error fetching orders:", err);
        } finally {
          setLoading(false);
        }
      };
      fetchOrders();
    }
  }, [user?._id]);

  if (!user) {
    navigate("/");
    return null;
  }

  const handleLogout = () => {
    logout();
    window.location.href = "/";
  };

  const renderContent = () => {
    switch (activeTab) {
      case "dashboard":
        return (
          <div className="text-gray-600 space-y-4">
            <p>
              Hello{" "}
              <span className="font-semibold text-black">{user.username}</span>{" "}
              {/* (not{" "} */}
              {/* <span className="font-bold text-black">{user.username}</span>?{" "}
              <button
                onClick={handleLogout}
                className="text-black font-semibold hover:underline"
              >
                Log out
              </button> */}
              {/* ) */}
            </p>
            <p className="leading-relaxed text-sm text-gray-500 catamaran">
              From your account dashboard you can view your{" "}
              <button
                onClick={() => setActiveTab("orders")}
                className="text-black font-semibold hover:underline"
              >
                recent orders
              </button>
              , manage your{" "}
              <button className="text-black font-semibold hover:underline">
                shipping and billing addresses
              </button>
              , and{" "}
              <button
                onClick={() => setActiveTab("details")}
                className="text-black font-semibold hover:underline"
              >
                edit your password and account details
              </button>
              .
            </p>

            {orders.length > 0 && (
              <div className="pt-8 mt-8 border-t border-gray-100">
                <h3 className="text-sm font-bold uppercase tracking-widest mb-4">
                  Recent Orders
                </h3>
                <div className="space-y-3">
                  {orders.slice(0, 3).map((order) => (
                    <div
                      key={order._id}
                      className="flex justify-between items-center text-xs p-3 bg-gray-50 rounded"
                    >
                      <span className="font-bold">#{order._id.slice(-6)}</span>
                      <span className="text-gray-400">
                        {new Date(order.createdAt).toLocaleDateString()}
                      </span>
                      <span className="font-bold text-black">
                        ${order.amount.toFixed(2)}
                      </span>
                      <div className="flex items-center gap-4">
                        {canCancel(order) && (
                          <button
                            onClick={() => handleCancelOrder(order)}
                            disabled={cancellingId === order._id}
                            className="text-red-500 font-bold border-b border-red-500 pb-0.5 disabled:text-gray-300 disabled:border-gray-300"
                          >
                            {cancellingId === order._id
                              ? "Cancelling..."
                              : "Cancel"}
                          </button>
                        )}
                        <button
                          onClick={() => setActiveTab("orders")}
                          className="text-black font-bold border-b border-black pb-0.5"
                        >
                          View
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      case "orders":
        return (
          <div className="space-y-6">
            <h2 className="text-xl font-bold uppercase tracking-widest">
              Recent Orders
            </h2>
            {loading ? (
              <div className="text-center py-10">Loading orders...</div>
            ) : orders.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm Catamaran">
                  <thead className="border-b border-gray-100 uppercase tracking-widest text-[10px] font-bold">
                    <tr>
                      <th className="py-4 px-2">Order</th>
                      <th className="py-4 px-2">Date</th>
                      <th className="py-4 px-2">Status</th>
                      <th className="py-4 px-2">Total</th>
                      <th className="py-4 px-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {orders.map((order) => (
                      <tr key={order._id} className="text-gray-500 font-light">
                        <td className="py-4 px-2 text-black font-medium">
                          #{order._id.slice(-6)}
                        </td>
                        <td className="py-4 px-2">
                          {new Date(order.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-4 px-2">
                          <span
                            className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${
                              order.status === "delivered"
                                ? "bg-green-50 text-green-600"
                                : order.status === "paid"
                                  ? "bg-blue-50 text-blue-600"
                                  : order.status === "cancelled"
                                    ? "bg-red-50 text-red-600"
                                    : "bg-gray-50 text-gray-500"
                            }`}
                          >
                            {order.status || "pending"}
                          </span>
                        </td>
                        <td className="py-4 px-2 text-black font-medium">
                          ${order.amount.toFixed(2)}
                        </td>
                        <td className="py-4 px-2 text-right">
                          <div className="flex items-center justify-end gap-4">
                            {canCancel(order) && (
                              <button
                                onClick={() => handleCancelOrder(order)}
                                disabled={cancellingId === order._id}
                                className="text-[10px] font-bold uppercase tracking-wider text-red-500 hover:text-red-700 transition-colors disabled:text-gray-300"
                                title="Annuler la commande"
                              >
                                {cancellingId === order._id
                                  ? "..."
                                  : "Cancel"}
                              </button>
                            )}
                            <button
                              onClick={() => handleDownloadInvoice(order._id)}
                              className="text-black hover:text-gray-500 transition-colors"
                              title="Download Invoice"
                            >
                              <BiDownload className="text-xl inline" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="border border-gray-200 p-8 text-center text-gray-500">
                No order has been made yet.
              </div>
            )}
          </div>
        );
      case "details":
        return (
          <div className="space-y-6">
            <h2 className="text-xl font-bold uppercase tracking-widest">
              Account Details
            </h2>
            <form className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="flex flex-col space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-gray-500">
                  First Name *
                </label>
                <input
                  type="text"
                  className="border border-gray-300 p-3 focus:outline-none focus:border-black"
                  defaultValue={user.firstName}
                />
              </div>
              <div className="flex flex-col space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-gray-500">
                  Last Name *
                </label>
                <input
                  type="text"
                  className="border border-gray-300 p-3 focus:outline-none focus:border-black"
                  defaultValue={user.lastName}
                />
              </div>
              <div className="md:col-span-2 flex flex-col space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-gray-500">
                  Display Name *
                </label>
                <input
                  type="text"
                  className="border border-gray-300 p-3 focus:outline-none focus:border-black"
                  defaultValue={user.username}
                />
                <span className="text-xs italic text-gray-400">
                  This will be how your name will be displayed in the account
                  section and in reviews
                </span>
              </div>
              <div className="md:col-span-2 flex flex-col space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-gray-500">
                  Email Address *
                </label>
                <input
                  type="email"
                  className="border border-gray-300 p-3 focus:outline-none focus:border-black"
                  defaultValue={user.email}
                />
              </div>

              <div className="md:col-span-2 pt-4 space-y-6">
                <h3 className="text-lg font-bold uppercase tracking-widest">
                  Password Change
                </h3>
                <div className="flex flex-col space-y-2">
                  <label className="text-xs font-bold uppercase tracking-widest text-gray-500">
                    Current Password (leave blank to leave unchanged)
                  </label>
                  <input
                    type="password"
                    title="Current Password"
                    placeholder="Current Password"
                    className="border border-gray-300 p-3 focus:outline-none focus:border-black"
                  />
                </div>
                <div className="flex flex-col space-y-2">
                  <label className="text-xs font-bold uppercase tracking-widest text-gray-500">
                    New Password (leave blank to leave unchanged)
                  </label>
                  <input
                    type="password"
                    title="New Password"
                    placeholder="New Password"
                    className="border border-gray-300 p-3 focus:outline-none focus:border-black"
                  />
                </div>
                <div className="flex flex-col space-y-2">
                  <label className="text-xs font-bold uppercase tracking-widest text-gray-500">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    title="Confirm New Password"
                    placeholder="Confirm New Password"
                    className="border border-gray-300 p-3 focus:outline-none focus:border-black"
                  />
                </div>
              </div>

              <div className="md:col-span-2 pb-5">
                <button className="bg-black text-white px-8 py-4 text-xs font-bold uppercase tracking-[0.2em] hover:bg-gray-700 ">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Banner */}
      <div className="relative w-full overflow-hidden">
        <img
          src="/assets/images/cart.jpg"
          alt="Checkout Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center">
            My Account
          </h1>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 mt-20">
        <div className="flex flex-col md:flex-row gap-20 px-15">
          {/* Sidebar */}
          <div className="w-full md:w-1/4 space-y-8">
            <div className="flex flex-col items-center md:items-start space-y-4 ">
              <div className="w-32 h-32 bg-gray-100 rounded-full flex items-center justify-center overflow-hidden">
                {user.img ? (
                  <img
                    src={user.img}
                    alt={user.username}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <BiUserCircle className="text-8xl text-gray-300" />
                )}
              </div>
              <div className="text-center md:text-left">
                <h2 className="text-3xl font-light tracking-widest uppercase">
                  Hello
                </h2>
                <p className="text-gray-400 lowercase Catamaran">
                  @{user.username}
                </p>
              </div>
            </div>

            <div className="flex flex-col space-y-4 pb-15 pt-3 ">
              <button
                onClick={() => setActiveTab("dashboard")}
                className={`text-[10px] font-bold text-left uppercase tracking-[0.2em] Catamaran transition-colors ${activeTab === "dashboard" ? "text-black" : "text-gray-400 hover:text-black"}`}
              >
                Dashboard
              </button>
              <button
                onClick={() => setActiveTab("orders")}
                className={`text-[10px] font-bold text-left uppercase tracking-[0.2em] Catamaran transition-colors ${activeTab === "orders" ? "text-black" : "text-gray-400 hover:text-black"}`}
              >
                Orders
              </button>
              <button
                onClick={() => setActiveTab("details")}
                className={`text-[10px] font-bold text-left uppercase tracking-[0.2em] Catamaran transition-colors ${activeTab === "details" ? "text-black" : "text-gray-400 hover:text-black"}`}
              >
                Account details
              </button>
              <button
                onClick={handleLogout}
                className="text-[10px] font-bold text-left uppercase tracking-[0.2em] Catamaran text-gray-400 hover:text-red-500 transition-colors flex items-center gap-2"
              >
                Log out
              </button>
            </div>
          </div>
          <div className="w-full md:w-3/4 pt-4 ">{renderContent()}</div>
        </div>
      </div>
      <Footer variant="black" />
    </div>
  );
};

export default MyAccount;
