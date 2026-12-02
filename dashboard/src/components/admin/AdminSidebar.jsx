import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BiGridAlt,
  BiPackage,
  BiCart,
  BiUser,
  BiEnvelope,
  BiCog,
  BiLogOut,
} from "react-icons/bi";

const AdminSidebar = () => {
  const location = useLocation();

  const handleLogout = () => {
    localStorage.removeItem("user");
    window.location.href = "/login";
  };

  const menuItems = [
    {
      name: "Dashboard",
      path: "/",
      icon: <BiGridAlt className="text-xl" />,
    },
    {
      name: "Products",
      path: "/products",
      icon: <BiPackage className="text-xl" />,
    },
    {
      name: "Orders",
      path: "/orders",
      icon: <BiCart className="text-xl" />,
    },
    {
      name: "Users",
      path: "/users",
      icon: <BiUser className="text-xl" />,
    },
    {
      name: "Messages",
      path: "/contacts",
      icon: <BiEnvelope className="text-xl" />,
    },
    {
      name: "Settings",
      path: "/settings",
      icon: <BiCog className="text-xl" />,
    },
  ];

  return (
    <div className="w-64 bg-gray-900 text-white min-h-screen flex flex-col">
      <div className="p-6">
        <Link to="/" className="flex items-center gap-3">
          <img
            src="/assets/images/logo_white.png"
            alt="Logo"
            className="w-24"
          />
          <span className="font-bold text-lg tracking-wider">ADMIN</span>
        </Link>
      </div>

      <nav className="flex-1 px-4 py-4 space-y-2">
        {menuItems.map((item) => (
          <Link
            key={item.name}
            to={item.path}
            className={`flex items-center gap-4 px-4 py-3 rounded-lg transition-colors ${
              location.pathname === item.path
                ? "bg-gray-800 text-white"
                : "text-gray-400 hover:bg-gray-800 hover:text-white"
            }`}
          >
            {item.icon}
            <span className="font-medium">{item.name}</span>
          </Link>
        ))}
      </nav>

      <div className="p-4 border-t border-gray-800">
        <button
          onClick={handleLogout}
          className="flex items-center gap-4 px-4 py-3 w-full text-gray-400 hover:text-white transition-colors"
        >
          <BiLogOut className="text-xl" />
          <span className="font-medium">Logout</span>
        </button>
      </div>
    </div>
  );
};

export default AdminSidebar;
