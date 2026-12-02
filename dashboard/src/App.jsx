import React, { useState, useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { userRequest } from "./api/axios";
import AdminLayout from "./components/admin/AdminLayout";
import Dashboard from "./pages/admin/Dashboard";
import AdminProducts from "./pages/admin/AdminProducts";
import AdminOrders from "./pages/admin/AdminOrders";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminContacts from "./pages/admin/AdminContacts";
import AdminSettings from "./pages/admin/AdminSettings";
import Login from "./pages/admin/Login";

const App = () => {
  const [user, setUser] = useState(JSON.parse(localStorage.getItem("user")));
  const isAdmin = user?.isAdmin;

  // Verify token on mount and listen for storage changes
  useEffect(() => {
    const checkToken = async () => {
      const currentUser = JSON.parse(localStorage.getItem("user"));
      if (currentUser?.accessToken) {
        try {
          // A simple request to verify the token
          await userRequest.get("/auth/users");
          setUser(currentUser);
        } catch (err) {
          if (err.response?.status === 401 || err.response?.status === 403) {
            console.log("Token expired or invalid, logging out...");
            localStorage.removeItem("user");
            setUser(null);
          }
        }
      }
    };

    checkToken();

    const handleStorageChange = () => {
      setUser(JSON.parse(localStorage.getItem("user")));
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/"
          element={isAdmin ? <AdminLayout /> : <Navigate to="/login" />}
        >
          <Route index element={<Dashboard />} />
          <Route path="products" element={<AdminProducts />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="contacts" element={<AdminContacts />} />
          <Route path="settings" element={<AdminSettings />} />
        </Route>
      </Routes>
    </Router>
  );
};

export default App;
