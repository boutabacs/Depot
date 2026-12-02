import React, { useState, useContext } from "react";
import { BiX } from "react-icons/bi";
import { publicRequest } from "../api/axios";
import { AuthContext } from "../context/AuthContext";

const AuthModal = ({ isOpen, onClose }) => {
  const { login } = useContext(AuthContext);
  const [activeTab, setActiveTab] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await publicRequest.post("/auth/login", {
        username,
        password,
      });
      login(res.data);
      setLoading(false);
      onClose();
    } catch (err) {
      setError(err.response?.data || "Something went wrong");
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    setLoading(true);
    setError(null);
    try {
      await publicRequest.post("/auth/register", { username, email, password });
      setLoading(false);
      setActiveTab("login"); 
    } catch (err) {
      setError(err.response?.data || "Something went wrong");
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center z-50 px-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm "
        onClick={onClose}
      ></div>

      <div className="bg-white w-full max-w-md shadow-2xl flex flex-col relative z-10 animate-in fade-in zoom-in duration-300">
        <button
          onClick={onClose}
          className="absolute -top-10 right-0 text-white text-3xl hover:text-gray-300 transition-colors"
        >
          <BiX />
        </button>

        <div className="flex border-b border-gray-50">
          <button
            onClick={() => {
              setActiveTab("login");
              setError(null);
            }}
            className={`flex-1 py-6 text-[10px] font-bold tracking-[0.2em] Catamaran uppercase transition-all ${
              activeTab === "login"
                ? "text-black bg-white"
                : "bg-[#F9F9F9] text-gray-400 "
            }`}
          >
            Login
          </button>
          <button
            onClick={() => {
              setActiveTab("register");
              setError(null);
            }}
            className={`flex-1 py-6 text-[10px] font-bold tracking-[0.2em] Catamaran uppercase transition-all ${
              activeTab === "register"
                ? "text-black bg-white"
                : "bg-[#F9F9F9] text-gray-400"
            }`}
          >
            Register
          </button>
        </div>

  
        <div className="p-8 md:p-12">
          {error && (
            <p className="text-red-500 text-[10px] Catamaran mb-4 uppercase tracking-widest">
              {error}
            </p>
          )}

          {activeTab === "login" ? (
            <div className="flex flex-col gap-6">
              <input
                type="text"
                placeholder="User Name"
                onChange={(e) => setUsername(e.target.value)}
                className="w-full border border-gray-100 p-4 text-xs Catamaran font-light focus:outline-none focus:border-gray-300 transition-colors"
              />
              <input
                type="password"
                placeholder="Password"
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-gray-100 p-4 text-xs Catamaran font-light focus:outline-none focus:border-gray-300 transition-colors"
              />
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="modal-remember"
                  className="accent-black w-3 h-3"
                />
                <label
                  htmlFor="modal-remember"
                  className="text-[10px] text-gray-400 Catamaran font-light cursor-pointer"
                >
                  Remember me
                </label>
              </div>
              <button
                onClick={handleLogin}
                disabled={loading}
                className="bg-black text-white w-full py-4 text-[10px] font-bold tracking-[0.2em] Catamaran uppercase hover:bg-gray-900 transition-colors mt-4 disabled:bg-gray-400"
              >
                {loading ? "Loading..." : "Login"}
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              <input
                type="text"
                placeholder="User Name"
                onChange={(e) => setUsername(e.target.value)}
                className="w-full border border-gray-100 p-4 text-xs Catamaran font-light focus:outline-none focus:border-gray-300 transition-colors"
              />
              <input
                type="email"
                placeholder="Email"
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-gray-100 p-4 text-xs Catamaran font-light focus:outline-none focus:border-gray-300 transition-colors"
              />
              <input
                type="password"
                placeholder="Password"
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-gray-100 p-4 text-xs Catamaran font-light focus:outline-none focus:border-gray-300 transition-colors"
              />
              <p className="text-[10px] text-gray-400 leading-relaxed Catamaran font-light">
                Your personal data will be used to support your experience
                throughout this website, to manage access to your account, and
                for other purposes described in our{" "}
                <span className="font-bold text-black cursor-pointer uppercase">
                  privacy policy
                </span>
                .
              </p>
              <button
                onClick={handleRegister}
                disabled={loading}
                className="bg-black text-white w-full py-4 text-[10px] font-bold tracking-[0.2em] Catamaran uppercase hover:bg-gray-900 transition-colors mt-4 disabled:bg-gray-400"
              >
                {loading ? "Loading..." : "Register"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AuthModal;
