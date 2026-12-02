import React, { useState } from "react";
import { publicRequest } from "../../api/axios";

const Login = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(false);
    try {
      console.log("Attempting admin login for:", username);
      const res = await publicRequest.post("/auth/login", {
        username,
        password,
      });
      console.log("Login response:", res.data);
      if (res.data.isAdmin) {
        localStorage.setItem("user", JSON.stringify(res.data));
        window.location.href = "/";
      } else {
        setError("Access denied. You are not an admin!");
      }
    } catch (err) {
      console.error("Login error:", err);
      setError(
        err.response?.data || "Wrong credentials or server connection failed!",
      );
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-900">
      <form onSubmit={handleLogin} className="bg-white p-10 rounded-xl shadow-2xl w-full max-w-md">
        <div className="text-center mb-8">
          <img src="/assets/images/logo.png" alt="Logo" className="w-32 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-800 tracking-wider">ADMIN PANEL</h2>
        </div>
        
        <div className="space-y-6">
          <div>
            <label className="block text-sm font-semibold text-gray-600 mb-2">Username</label>
            <input
              type="text"
              placeholder="admin"
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-600 mb-2">Password</label>
            <input
              type="password"
              placeholder="******"
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all"
            />
          </div>
          
          {error && <p className="text-red-500 text-sm font-medium">{error}</p>}
          
          <button
            type="submit"
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-bold hover:bg-blue-700 transition-colors shadow-lg shadow-blue-500/30"
          >
            LOGIN
          </button>
        </div>
      </form>
    </div>
  );
};

export default Login;
