import React, { useState, useEffect } from "react";
import { BiSearch, BiTrash, BiLockAlt, BiShieldAlt } from "react-icons/bi";
import { userRequest } from "../../api/axios";

const AdminUsers = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const getUsers = async () => {
      setLoading(true);
      try {
        const res = await userRequest.get("/auth/users");
        // Filter out admin users from the list
        const filteredUsers = Array.isArray(res.data) 
          ? res.data.filter(user => !user.isAdmin) 
          : [];
        setUsers(filteredUsers);
      } catch (err) {
        console.error("Error fetching users:", err);
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem("user");
          window.location.href = "/login";
        }
      } finally {
        setLoading(false);
      }
    };
    getUsers();
  }, []);

  const handleDelete = async (id) => {
    try {
      await userRequest.delete(`/auth/users/${id}`); // Need to add delete route in backend
      setUsers(users.filter((user) => user._id !== id));
    } catch (err) {
      console.error("Error deleting user:", err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h2 className="text-2xl font-bold text-gray-800">Manage Users</h2>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-6 border-b border-gray-100">
          <div className="flex-1 relative">
            <BiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xl" />
            <input
              type="text"
              placeholder="Search by name, email..."
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-10 text-center text-gray-500">Loading users...</div>
          ) : (
            <table className="w-full text-left">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">User</th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">Role</th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">Status</th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">Joined Date</th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="px-6 py-10 text-center text-gray-500">No users found.</td>
                  </tr>
                ) : (
                  users.map((user) => (
                    <tr key={user._id}>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 bg-gray-200 rounded-full flex items-center justify-center">
                            {user.img ? (
                              <img src={user.img} alt={user.username} className="w-full h-full rounded-full object-cover" />
                            ) : (
                              <span className="text-sm font-bold text-gray-600">
                                {user.username.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div>
                            <p className="text-sm font-medium text-gray-800">{user.username}</p>
                            <p className="text-xs text-gray-500">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${user.isAdmin ? "bg-purple-100 text-purple-700" : "bg-gray-100 text-gray-700"}`}>
                          {user.isAdmin ? "Admin" : "Customer"}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-700">
                          Active
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {new Date(user.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <button className="p-2 text-gray-400 hover:text-blue-600 transition-colors">
                            <BiShieldAlt className="text-xl" />
                          </button>
                          <button className="p-2 text-gray-400 hover:text-orange-600 transition-colors">
                            <BiLockAlt className="text-xl" />
                          </button>
                          <button onClick={() => handleDelete(user._id)} className="p-2 text-gray-400 hover:text-red-600 transition-colors">
                            <BiTrash className="text-xl" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminUsers;
