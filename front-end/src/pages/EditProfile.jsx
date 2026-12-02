import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { BiUserCircle, BiCamera } from "react-icons/bi";
import Footer from "../components/Footer";
import { userRequest } from "../api/axios";

const EditProfile = ({ currentUser }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  const [formData, setFormData] = useState({
    username: currentUser?.username || "",
    firstName: currentUser?.firstName || "",
    lastName: currentUser?.lastName || "",
    email: currentUser?.email || "",
    website: currentUser?.website || "",
    description: currentUser?.description || "",
    password: "",
    repeatPassword: "",
    img: currentUser?.img || "",
  });

  // Update form if currentUser changes
  useEffect(() => {
    console.log("Current User in EditProfile:", currentUser);
    if (currentUser) {
      setFormData((prev) => ({
        ...prev,
        username: currentUser.username || "",
        firstName: currentUser.firstName || "",
        lastName: currentUser.lastName || "",
        email: currentUser.email || "",
        website: currentUser.website || "",
        description: currentUser.description || "",
        img: currentUser.img || "",
      }));
    }
  }, [currentUser]);

  if (!currentUser) {
    navigate("/");
    return null;
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    if (formData.password && formData.password !== formData.repeatPassword) {
      setMessage({ type: "error", text: "Passwords do not match!" });
      setLoading(false);
      return;
    }

    try {
      const updateData = {
        username: formData.username,
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        website: formData.website,
        description: formData.description,
        img: formData.img,
      };

      if (formData.password) {
        updateData.password = formData.password;
      }

      const userId = currentUser._id || currentUser.id;
      if (!userId) {
        throw new Error("User ID not found. Please logout and login again.");
      }

      console.log("Sending update request to auth/" + userId);
      const res = await userRequest.put(`auth/${userId}`, updateData);
      console.log("Update response:", res.data);

      // Update local storage with new user data while preserving token
      const updatedUser = {
        ...currentUser,
        ...res.data,
      };
      localStorage.setItem("user", JSON.stringify(updatedUser));
      
      setMessage({ type: "success", text: "Profile updated successfully! Refreshing..." });
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } catch (err) {
      console.error("Error updating profile:", err);
      const errorMsg = err.response?.data?.message || err.response?.data || err.message || "Something went wrong!";
      setMessage({ type: "error", text: typeof errorMsg === 'string' ? errorMsg : "Update failed. Please check your data." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Banner */}
      <div className="relative w-full overflow-hidden h-[400px]">
        <img
          src="/assets/images/cart.jpg"
          alt="Edit Profile Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center">
            Edit Profile
          </h1>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-20 ">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-xl font-bold uppercase tracking-widest mb-10 Montserrat text-center">
            Edit Profile
          </h2>

          {message.text && (
            <div className={`mb-8 p-4 text-sm font-bold uppercase tracking-widest text-center ${
              message.type === "success" ? "bg-green-50 text-green-600 border border-green-200" : "bg-red-50 text-red-600 border border-red-200"
            }`}>
              {message.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-8">
            {/* Avatar Section */}
            <div className="flex flex-col items-center space-y-4 mb-10">
              <div className="relative w-32 h-32 group">
                <div className="w-full h-full rounded-full overflow-hidden bg-gray-100 border border-gray-200">
                  {formData.img ? (
                    <img
                      src={formData.img}
                      alt="Avatar"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <BiUserCircle className="w-full h-full text-gray-300" />
                  )}
                </div>
                <label className="absolute bottom-0 right-0 bg-black text-white p-2 rounded-full cursor-pointer hover:bg-gray-800 transition-colors shadow-lg">
                  <BiCamera className="text-xl" />
                  <input type="file" className="hidden" accept="image/*" />
                </label>
              </div>
              <div className="w-full">
                <label className="text-xs font-bold uppercase tracking-widest Montserrat mb-2 block text-gray-500">
                  Avatar URL
                </label>
                <input
                  type="text"
                  name="img"
                  value={formData.img}
                  onChange={handleChange}
                  placeholder="Paste image URL here"
                  className="w-full border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm"
                />
              </div>
            </div>

            {/* Username */}
            <div className="flex flex-col space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest Montserrat text-gray-500">
                Username
              </label>
              <input
                type="text"
                name="username"
                value={formData.username}
                onChange={handleChange}
                className="border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* First Name */}
              <div className="flex flex-col space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest Montserrat text-gray-500">
                  First Name
                </label>
                <input
                  type="text"
                  name="firstName"
                  value={formData.firstName}
                  onChange={handleChange}
                  className="border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm"
                />
              </div>

              {/* Last Name */}
              <div className="flex flex-col space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest Montserrat text-gray-500">
                  Last Name
                </label>
                <input
                  type="text"
                  name="lastName"
                  value={formData.lastName}
                  onChange={handleChange}
                  className="border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm"
                />
              </div>
            </div>

            {/* Email */}
            <div className="flex flex-col space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest Montserrat text-gray-500">
                Email
              </label>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className="border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm"
              />
            </div>

            {/* Website */}
            <div className="flex flex-col space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest Montserrat text-gray-500">
                Website
              </label>
              <input
                type="text"
                name="website"
                value={formData.website}
                onChange={handleChange}
                className="border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm"
              />
            </div>

            {/* Description */}
            <div className="flex flex-col space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest Montserrat text-gray-500">
                Description
              </label>
              <textarea
                name="description"
                rows="4"
                value={formData.description}
                onChange={handleChange}
                className="border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm resize-none"
              ></textarea>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Password */}
              <div className="flex flex-col space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest Montserrat text-gray-500">
                  New Password
                </label>
                <input
                  type="password"
                  name="password"
                  placeholder="Leave blank to keep current"
                  value={formData.password}
                  onChange={handleChange}
                  className="border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm"
                />
              </div>

              {/* Repeat Password */}
              <div className="flex flex-col space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest Montserrat text-gray-500">
                  Confirm Password
                </label>
                <input
                  type="password"
                  name="repeatPassword"
                  placeholder="Leave blank to keep current"
                  value={formData.repeatPassword}
                  onChange={handleChange}
                  className="border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Montserrat text-sm"
                />
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-6 text-center">
              <button
                type="submit"
                disabled={loading}
                className="bg-black text-white px-10 py-5 text-[11px] font-bold uppercase tracking-[0.2em] hover:bg-gray-800 transition-all duration-300 disabled:bg-gray-400"
              >
                {loading ? "Updating..." : "Update Profile"}
              </button>
            </div>
          </form>
        </div>
      </div>
      <Footer variant="black" />
    </div>
  );
};

export default EditProfile;
