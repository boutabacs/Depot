import React, { useState, useEffect } from "react";
import { BiPackage, BiCart, BiUser, BiTrendingUp } from "react-icons/bi";
import { userRequest } from "../../api/axios";

const Dashboard = () => {
  const [statsData, setStatsData] = useState({
    products: 0,
    orders: 0,
    users: 0,
    revenue: 0,
  });
  const [recentOrders, setRecentOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      setLoading(true);
      try {
        console.log("Fetching dashboard data...");
        const [productsRes, ordersRes, usersRes] = await Promise.all([
          userRequest.get("/product"),
          userRequest.get("/order"),
          userRequest.get("/auth/users"),
        ]);

        console.log("Dashboard data fetched successfully");
        const orders = Array.isArray(ordersRes.data) ? ordersRes.data : [];
        const products = Array.isArray(productsRes.data)
          ? productsRes.data
          : [];
        const users = Array.isArray(usersRes.data) ? usersRes.data : [];

        // Les commandes annulées ne génèrent pas de chiffre d'affaires.
        const totalRevenue = orders.reduce(
          (acc, order) =>
            acc + (order.status === "cancelled" ? 0 : order.amount || 0),
          0,
        );

        // Les comptes administrateurs ne sont pas comptés comme clients.
        const customerCount = users.filter((u) => !u.isAdmin).length;

        setStatsData({
          products: products.length,
          orders: orders.length,
          users: customerCount,
          revenue: totalRevenue.toFixed(2),
        });

        setRecentOrders(orders.slice(0, 5));
      } catch (err) {
        console.error("Error fetching dashboard data:", err);
        // If error is 401 or 403, redirect to login
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem("user");
          window.location.href = "/login";
        }
      } finally {
        setLoading(false);
      }
    };
    fetchDashboardData();
  }, []);

  const stats = [
    {
      label: "Total Products",
      value: statsData.products,
      icon: <BiPackage className="text-2xl" />,
      color: "bg-blue-500",
    },
    {
      label: "Total Orders",
      value: statsData.orders,
      icon: <BiCart className="text-2xl" />,
      color: "bg-green-500",
    },
    {
      label: "Total Users",
      value: statsData.users,
      icon: <BiUser className="text-2xl" />,
      color: "bg-purple-500",
    },
    {
      label: "Total Revenue",
      value: `$${statsData.revenue}`,
      icon: <BiTrendingUp className="text-2xl" />,
      color: "bg-orange-500",
    },
  ];

  if (loading)
    return (
      <div className="p-10 text-center text-gray-500">Loading Dashboard...</div>
    );

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex items-center gap-4"
          >
            <div className={`${stat.color} p-3 rounded-lg text-white`}>
              {stat.icon}
            </div>
            <div>
              <p className="text-sm text-gray-500">{stat.label}</p>
              <h3 className="text-2xl font-bold text-gray-800">{stat.value}</h3>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
          <h3 className="text-lg font-bold mb-4">Recent Orders</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="pb-3 font-semibold text-sm text-gray-500">
                    Order ID
                  </th>
                  <th className="pb-3 font-semibold text-sm text-gray-500">
                    Customer
                  </th>
                  <th className="pb-3 font-semibold text-sm text-gray-500">
                    Total
                  </th>
                  <th className="pb-3 font-semibold text-sm text-gray-500">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan="4"
                      className="py-10 text-center text-gray-500 text-sm"
                    >
                      No orders yet.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((order) => (
                    <tr key={order._id}>
                      <td className="py-3 text-sm font-medium">
                        #{order._id.substring(0, 8)}
                      </td>
                      <td className="py-3 text-sm">
                        {order.address?.firstName || order.address?.lastName
                          ? `${order.address.firstName} ${order.address.lastName}`
                          : "Guest Customer"}
                      </td>
                      <td className="py-3 text-sm">${order.amount}</td>
                      <td className="py-3">
                        <span
                          className={`px-2 py-1 text-xs font-semibold rounded-full ${
                            order.status === "delivered"
                              ? "bg-green-100 text-green-700"
                              : order.status === "cancelled"
                                ? "bg-red-100 text-red-700"
                                : order.status === "pending"
                                  ? "bg-yellow-100 text-yellow-700"
                                  : "bg-blue-100 text-blue-700"
                          }`}
                        >
                          {order.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
          <h3 className="text-lg font-bold mb-4">Top Products</h3>
          <div className="space-y-4 text-center py-10 text-gray-500">
            <p className="text-sm italic">Stats functionality coming soon...</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
