import React from "react";
import { Outlet } from "react-router-dom";
import AdminSidebar from "./AdminSidebar";

const AdminLayout = () => {
  const user = JSON.parse(localStorage.getItem("user"));

  return (
    <div className="flex bg-gray-100 min-h-screen">
      <AdminSidebar />
      <div className="flex-1 overflow-auto">
        <header className="bg-white shadow-sm px-8 py-4 flex items-center justify-between sticky top-0 z-10">
          <h1 className="text-xl font-semibold text-gray-800">Admin Panel</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-500">
              Welcome, <span className="font-bold">{user?.username || "Admin"}</span>
            </span>
            <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center text-white">
              <span className="text-sm font-bold uppercase">
                {user?.username?.charAt(0) || "A"}
              </span>
            </div>
          </div>
        </header>
        <main className="p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
