import React, { useState, useEffect } from "react";
import { BiSearch, BiFilterAlt, BiShow, BiX } from "react-icons/bi";
import { userRequest } from "../../api/axios";

// Cycle de vie simplifié : le paiement est tracé séparément
// (colonne Payment / paid_at), pas via le statut de commande.
const ORDER_STATUSES = ["pending", "delivered", "cancelled"];

const AdminOrders = () => {
  const [orders, setOrders] = useState([]);
  const [filteredOrders, setFilteredOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  // Commande ouverte dans la fenetre de details (null = fermee).
  const [selectedOrder, setSelectedOrder] = useState(null);

  useEffect(() => {
    const getOrders = async () => {
      setLoading(true);
      try {
        const res = await userRequest.get("/order");
        const data = Array.isArray(res.data) ? res.data : [];
        setOrders(data);
        setFilteredOrders(data);
      } catch (err) {
        console.error("Error fetching orders:", err);
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem("user");
          window.location.href = "/login";
        }
      } finally {
        setLoading(false);
      }
    };
    getOrders();
  }, []);

  useEffect(() => {
    const results = orders.filter((order) => {
      const customerName =
        `${order.address?.firstName || ""} ${order.address?.lastName || ""}`.toLowerCase();
      const orderId = order._id.toLowerCase();
      const matchesSearch =
        customerName.includes(searchTerm.toLowerCase()) ||
        orderId.includes(searchTerm.toLowerCase());
      const matchesStatus =
        statusFilter === "all" || order.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
    setFilteredOrders(results);
  }, [searchTerm, statusFilter, orders]);

  const handleExport = () => {
    if (filteredOrders.length === 0) return;

    const headers = [
      "Order ID",
      "Customer",
      "Date",
      "Total",
      "Payment",
      "Status",
    ];
    const csvContent = [
      headers.join(","),
      ...filteredOrders.map((order) => {
        const customer = `${order.address?.firstName || ""} ${order.address?.lastName || ""}`;
        const date = new Date(order.createdAt).toLocaleDateString();
        return [
          order._id,
          `"${customer}"`,
          date,
          order.amount,
          order.paymentMethod,
          order.status,
        ].join(",");
      }),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `orders_export_${new Date().toISOString().split("T")[0]}.csv`,
    );
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleStatusChange = async (orderId, newStatus) => {
    try {
      const res = await userRequest.put(`/order/${orderId}`, {
        status: newStatus,
      });
      setOrders(orders.map((o) => (o._id === orderId ? res.data : o)));
    } catch (err) {
      console.error("Error updating order status:", err);
      alert(
        err.response?.data?.error ||
          "Impossible de mettre à jour le statut de la commande.",
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h2 className="text-2xl font-bold text-gray-800 tracking-tight">
          Manage Orders
        </h2>
        <div className="flex items-center gap-4">
          <div className="relative">
            <BiFilterAlt className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="pl-10 pr-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium hover:border-gray-300 transition-all outline-none focus:ring-2 focus:ring-blue-500 appearance-none cursor-pointer min-w-[140px]"
            >
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 bg-blue-600 text-white px-6 py-2 rounded-xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/25 active:scale-95"
          >
            <span>Export Orders</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-6 border-b border-gray-100">
          <div className="flex-1 relative">
            <BiSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 text-xl" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by Order ID or Customer name..."
              className="w-full pl-12 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-20 text-center text-gray-400">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-blue-500 border-t-transparent mb-4"></div>
              <p className="font-medium">Loading orders...</p>
            </div>
          ) : (
            <table className="w-full text-left">
              <thead className="bg-gray-50/50 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 font-bold text-xs text-gray-400 uppercase tracking-widest">
                    Order ID
                  </th>
                  <th className="px-6 py-4 font-bold text-xs text-gray-400 uppercase tracking-widest">
                    Customer
                  </th>
                  <th className="px-6 py-4 font-bold text-xs text-gray-400 uppercase tracking-widest">
                    Date
                  </th>
                  <th className="px-6 py-4 font-bold text-xs text-gray-400 uppercase tracking-widest">
                    Total
                  </th>
                  <th className="px-6 py-4 font-bold text-xs text-gray-400 uppercase tracking-widest">
                    Payment
                  </th>
                  <th className="px-6 py-4 font-bold text-xs text-gray-400 uppercase tracking-widest">
                    Status
                  </th>
                  <th className="px-6 py-4 font-bold text-xs text-gray-400 uppercase tracking-widest">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan="7"
                      className="px-6 py-20 text-center text-gray-400"
                    >
                      <p className="text-lg font-medium">No orders found.</p>
                      <p className="text-sm">
                        Try adjusting your search or filters.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order) => (
                    <tr
                      key={order._id}
                      className="hover:bg-gray-50/50 transition-colors"
                    >
                      <td className="px-6 py-4 text-sm font-bold text-blue-600">
                        #{order._id.substring(0, 8)}
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm font-semibold text-gray-800">
                          {order.address?.firstName || order.address?.lastName
                            ? `${order.address.firstName} ${order.address.lastName}`
                            : "Guest Customer"}
                        </p>
                        <p className="text-[10px] text-gray-400 uppercase tracking-tighter">
                          {order.address?.email}
                        </p>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {new Date(order.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4 text-sm font-bold text-gray-900">
                        ${order.amount}
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2 py-1 bg-gray-100 text-[10px] font-bold text-gray-600 rounded-md uppercase tracking-wider">
                          {order.paymentMethod === "stripe" ? "Card" : "Cash"}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <select
                          value={order.status}
                          onChange={(e) =>
                            handleStatusChange(order._id, e.target.value)
                          }
                          className={`px-3 py-1.5 text-[10px] font-bold rounded-full outline-none cursor-pointer uppercase tracking-widest transition-all ${
                            order.status === "delivered"
                              ? "bg-green-100 text-green-700 hover:bg-green-200"
                              : order.status === "pending"
                                ? "bg-yellow-100 text-yellow-700 hover:bg-yellow-200"
                                : order.status === "cancelled"
                                  ? "bg-red-100 text-red-700 hover:bg-red-200"
                                  : "bg-blue-100 text-blue-700 hover:bg-blue-200"
                          }`}
                        >
                          {/* Statuts historiques (paid/processing/shipped) :
                              affichés pour ne pas mentir, mais non sélectionnables. */}
                          {!ORDER_STATUSES.includes(order.status) && (
                            <option value={order.status} disabled>
                              {order.status}
                            </option>
                          )}
                          <option value="pending">pending</option>
                          <option value="delivered">delivered</option>
                          <option value="cancelled">cancelled</option>
                        </select>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => setSelectedOrder(order)}
                          title="Voir le détail de la commande"
                          className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                        >
                          <BiShow className="text-xl" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Fenetre de details : client, paiement, produits et quantites. */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between p-6 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-bold text-gray-800">
                  Commande #{selectedOrder._id.substring(0, 8)}
                </h3>
                <p className="text-xs text-gray-400 mt-1">
                  {new Date(selectedOrder.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-all"
              >
                <BiX className="text-xl" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* Client */}
                <div>
                  <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">
                    Client
                  </h4>
                  <p className="text-sm font-semibold text-gray-800">
                    {selectedOrder.address?.firstName ||
                    selectedOrder.address?.lastName
                      ? `${selectedOrder.address?.firstName || ""} ${selectedOrder.address?.lastName || ""}`.trim()
                      : "Guest Customer"}
                  </p>
                  <p className="text-sm text-gray-500">
                    {selectedOrder.address?.email || "—"}
                  </p>
                  <p className="text-sm text-gray-500">
                    {selectedOrder.address?.phone || "—"}
                  </p>
                  <p className="text-sm text-gray-500">
                    {[
                      selectedOrder.address?.address,
                      selectedOrder.address?.city,
                      selectedOrder.address?.postalCode,
                      selectedOrder.address?.country,
                    ]
                      .filter(Boolean)
                      .join(", ") || "Adresse non renseignée"}
                  </p>
                </div>

                {/* Paiement et statut */}
                <div>
                  <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">
                    Paiement
                  </h4>
                  <span className="inline-block px-2 py-1 bg-gray-100 text-[10px] font-bold text-gray-600 rounded-md uppercase tracking-wider">
                    {selectedOrder.paymentMethod === "stripe"
                      ? "Carte (Stripe)"
                      : "Espèces à la livraison"}
                  </span>
                  <p className="text-sm text-gray-500 mt-2">
                    {selectedOrder.paidAt
                      ? `Payé le ${new Date(selectedOrder.paidAt).toLocaleString()}`
                      : "Non payé"}
                  </p>
                  {selectedOrder.paymentId && (
                    <p className="text-[11px] text-gray-400 mt-1 break-all">
                      Réf. : {selectedOrder.paymentId}
                    </p>
                  )}
                  <p className="mt-3">
                    <span
                      className={`inline-block px-3 py-1 text-[10px] font-bold rounded-full uppercase tracking-widest ${
                        selectedOrder.status === "delivered"
                          ? "bg-green-100 text-green-700"
                          : selectedOrder.status === "pending"
                            ? "bg-yellow-100 text-yellow-700"
                            : selectedOrder.status === "cancelled"
                              ? "bg-red-100 text-red-700"
                              : "bg-blue-100 text-blue-700"
                      }`}
                    >
                      {selectedOrder.status}
                    </span>
                  </p>
                </div>
              </div>

              {/* Produits commandes */}
              <div>
                <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">
                  Produits
                </h4>
                {(selectedOrder.products || []).length === 0 ? (
                  <p className="text-sm text-gray-400">
                    Aucun produit enregistré pour cette commande.
                  </p>
                ) : (
                  <div className="border border-gray-100 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gray-50/50 text-[10px] uppercase tracking-widest text-gray-400">
                        <tr>
                          <th className="px-4 py-2 font-bold">Produit</th>
                          <th className="px-4 py-2 font-bold text-center">
                            Qté
                          </th>
                          <th className="px-4 py-2 font-bold text-right">
                            Prix unit.
                          </th>
                          <th className="px-4 py-2 font-bold text-right">
                            Sous-total
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {selectedOrder.products.map((item, idx) => {
                          const qty = Number(item.quantity) || 0;
                          const unit = Number(item.unitPrice) || 0;
                          return (
                            <tr
                              key={`${item.productId}-${idx}`}
                              className="text-gray-700"
                            >
                              <td className="px-4 py-2 font-medium">
                                {item.title || item.productId}
                              </td>
                              <td className="px-4 py-2 text-center">{qty}</td>
                              <td className="px-4 py-2 text-right">
                                ${unit.toFixed(2)}
                              </td>
                              <td className="px-4 py-2 text-right font-semibold">
                                ${(qty * unit).toFixed(2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="flex justify-end mt-3">
                  <p className="text-sm text-gray-600">
                    Total :{" "}
                    <span className="font-bold text-gray-900">
                      ${Number(selectedOrder.amount || 0).toFixed(2)}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminOrders;
