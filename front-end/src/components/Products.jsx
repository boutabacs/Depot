import React, { useState, useEffect, useContext } from "react";
import { BiChevronDown, BiHeart } from "react-icons/bi";
import { Link } from "react-router-dom";
import { publicRequest } from "../api/axios";
import { CartContext } from "../context/CartContext";
import { WishlistContext } from "../context/WishlistContext";
import { AuthContext } from "../context/AuthContext";
import { isSoldOut } from "../utils/stock";

const Products = ({ category, sort }) => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const { addToCart } = useContext(CartContext);
  const { addToWishlist } = useContext(WishlistContext);
  const { user, openAuthModal } = useContext(AuthContext);

  const handleAddToCart = (product) => {
    if (isSoldOut(product)) return;
    if (!user) {
      openAuthModal();
      return;
    }
    addToCart(product);
  };

  const handleAddToWishlist = (product) => {
    if (!user) {
      openAuthModal();
      return;
    }
    addToWishlist(product);
  };

  const categories = [
    "ALL",
    "HOME DECOR",
    "LIGHTING",
    "DECORATION",
    "VASES",
    "BASICS",
  ];

  useEffect(() => {
    const getProducts = async () => {
      try {
        const res = await publicRequest.get(
          category && category !== "ALL"
            ? `/product?category=${category.toLowerCase()}`
            : "/product",
        );
        setProducts(res.data);
        setLoading(false);
      } catch (err) {
        console.error("Error fetching products:", err);
        setLoading(false);
      }
    };
    getProducts();
  }, [category]);

  return (
    <section className="bg-white py-16 px-4 md:px-20">
      {/* filter */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-12 gap-6">
        <div className="flex flex-wrap gap-4 md:gap-8">
          {categories.map((cat) => (
            <button
              key={cat}
              className={`text-[10px] md:text-xs font-bold tracking-[0.2em] transition-colors Catamaran ${
                category === cat || (!category && cat === "ALL")
                  ? "text-black border-b-2 border-black"
                  : "text-gray-400 hover:text-black"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 cursor-pointer group">
          <span className="text-[10px] md:text-xs font-bold tracking-[0.2em] Catamaran group-hover:text-gray-500">
            FILTER
          </span>
          <BiChevronDown className="text-sm transition-transform group-hover:rotate-180" />
        </div>
      </div>

      {/* products  */}
      {loading ? (
        <div className="flex justify-center items-center h-64 ">
          <p className="Catamaran text-sm text-gray-400 tracking-widest uppercase animate-pulse">
            Loading Products...
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 md:gap-x-12 gap-y-12 md:gap-y-16 ">
          {products.map((item) => (
            <div key={item._id} className="group relative flex flex-col">
              <div className="relative overflow-hidden  bg-[#f9f9f9] ">
                <Link to={`/product/${item._id}`}>
                  <img
                    src={item.img}
                    alt={item.title}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                </Link>

                {isSoldOut(item) && (
                  <span className="absolute top-4 left-4 bg-gray-800 text-white text-[10px] px-2 py-1 font-bold tracking-widest uppercase">
                    Sold Out
                  </span>
                )}
                <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                  <button
                    onClick={() => handleAddToWishlist(item)}
                    className="w-10 h-10 bg-white rounded-full flex items-center justify-center hover:bg-black hover:text-white transition-colors shadow-sm"
                  >
                    <BiHeart className="text-lg" />
                  </button>
                </div>
              </div>
              <div className="mt-6 text-center flex flex-col items-center">
                <Link
                  to={`/product/${item._id}`}
                  className="text-sm md:text-base font-medium text-gray-900 mb-2 hover:text-gray-600 transition-colors Catamaran tracking-wide uppercase"
                >
                  {item.title}
                </Link>
                <div className="flex items-center gap-3">
                  <span className="text-sm md:text-base font-semibold text-gray-900 Catamaran">
                    ${item.price}
                  </span>
                </div>
                {isSoldOut(item) ? (
                  <span className="mt-4 text-[10px] font-bold tracking-[0.2em] text-gray-400 Catamaran uppercase">
                    Out of stock
                  </span>
                ) : (
                  <button
                    onClick={() => handleAddToCart(item)}
                    className="mt-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300 text-[10px] font-bold tracking-[0.2em] border-b-2 border-black pb-1 hover:text-gray-500 hover:border-gray-500 Catamaran"
                  >
                    ADD TO CART
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default Products;
