import React, { useState, useEffect } from "react";
import { BiPlus, BiPencil, BiTrash, BiSearch } from "react-icons/bi";
import { publicRequest, userRequest } from "../../api/axios";
import ProductModal from "../../components/admin/ProductModal";

const AdminProducts = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);

  useEffect(() => {
    const getProducts = async () => {
      setLoading(true);
      try {
        const res = await publicRequest.get("/product");
        setProducts(Array.isArray(res.data) ? res.data : []);
      } catch (err) {
        console.error("Error fetching products:", err);
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem("user");
          window.location.href = "/login";
        }
      } finally {
        setLoading(false);
      }
    };
    getProducts();
  }, []);

  const handleDelete = async (id) => {
    if (window.confirm("Are you sure you want to delete this product?")) {
      try {
        await userRequest.delete(`/product/${id}`);
        setProducts(products.filter((item) => item._id !== id));
      } catch (err) {
        console.error("Error deleting product:", err);
      }
    }
  };

  const handleModalSubmit = async (formData) => {
    try {
      if (selectedProduct) {
        // update
        const res = await userRequest.put(
          `/product/${selectedProduct._id}`,
          formData,
        );
        setProducts(
          products.map((p) => (p._id === selectedProduct._id ? res.data : p)),
        );
      } else {
        // create
        const res = await userRequest.post("/product", formData);
        setProducts([res.data, ...products]);
      }
      setIsModalOpen(false);
      setSelectedProduct(null);
    } catch (err) {
      console.error("Error saving product:", err);
      alert(
        err.response?.data?.error ||
          "Error saving product. Check console.",
      );
    }
  };

  const openAddModal = () => {
    setSelectedProduct(null);
    setIsModalOpen(true);
  };

  const openEditModal = (product) => {
    setSelectedProduct(product);
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h2 className="text-2xl font-bold text-gray-800">Manage Products</h2>
        <button
          onClick={openAddModal}
          className="flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
        >
          <BiPlus className="text-xl" />
          <span>Add New Product</span>
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-6 border-b border-gray-100 flex items-center gap-4">
          <div className="flex-1 relative">
            <BiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xl" />
            <input
              type="text"
              placeholder="Search products..."
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <select className="px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
            <option>All Categories</option>
            <option>Category 1</option>
            <option>Category 2</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-10 text-center text-gray-500">
              Loading products...
            </div>
          ) : (
            <table className="w-full text-left">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">
                    Product
                  </th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">
                    Price
                  </th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">
                    Stock
                  </th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">
                    Reserved
                  </th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">
                    Available
                  </th>
                  <th className="px-6 py-4 font-semibold text-sm text-gray-500">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {products.length === 0 ? (
                  <tr>
                    <td
                      colSpan="6"
                      className="px-6 py-10 text-center text-gray-500"
                    >
                      No products found.
                    </td>
                  </tr>
                ) : (
                  products.map((product) => (
                    <tr key={product._id}>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center">
                            <img
                              src={product.img}
                              alt={product.title}
                              className="w-10 h-10 object-cover rounded-md"
                            />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-gray-800">
                              {product.title}
                            </p>
                            <p className="text-xs text-gray-500">
                              SKU: {product._id.substring(0, 8)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm font-medium text-gray-800">
                        ${product.price}
                      </td>
                      <td className="px-6 py-4 text-sm font-medium text-gray-800">
                        {product.stock ?? 0}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {product.reserved ?? 0}
                      </td>
                      <td className="px-6 py-4">
                        {(() => {
                          const available = product.available ?? 0;
                          const sellable = product.inStock && available > 0;
                          return (
                            <span
                              className={`px-2 py-1 text-xs font-semibold rounded-full ${sellable ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}
                            >
                              {sellable ? available : "Out of stock"}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => openEditModal(product)}
                            className="p-2 text-gray-400 hover:text-blue-600 transition-colors"
                          >
                            <BiPencil className="text-xl" />
                          </button>
                          <button
                            onClick={() => handleDelete(product._id)}
                            className="p-2 text-gray-400 hover:text-red-600 transition-colors"
                          >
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

      <ProductModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleModalSubmit}
        initialData={selectedProduct}
      />
    </div>
  );
};

export default AdminProducts;
