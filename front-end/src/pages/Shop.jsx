import React, { useState, useEffect, useContext } from "react";
import { BiChevronDown, BiHeart, BiStar, BiSolidStar } from "react-icons/bi";
import Footer from "../components/Footer";
import { publicRequest } from "../api/axios";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CartContext } from "../context/CartContext";
import { WishlistContext } from "../context/WishlistContext";
import { AuthContext } from "../context/AuthContext";
import { isSoldOut } from "../utils/stock";

const Shop = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [cat, setCat] = useState("ALL");
  const { addToCart } = useContext(CartContext);
  const { addToWishlist, removeFromWishlist, isInWishlist } =
    useContext(WishlistContext);
  const { user, openAuthModal } = useContext(AuthContext);

  const handleAddToCart = (product) => {
    if (isSoldOut(product)) return;
    if (!user) {
      openAuthModal();
      return;
    }
    addToCart(product);
  };
  const location = useLocation();
  const navigate = useNavigate();
  const searchQuery = new URLSearchParams(location.search).get("search");

  useEffect(() => {
    const getProducts = async () => {
      setLoading(true);
      try {
        let url = "/product";
        if (searchQuery) {
          url += `?search=${searchQuery}`;
        } else if (cat !== "ALL") {
          url += `?category=${cat.toLowerCase()}`;
        }

        const res = await publicRequest.get(url);
        setProducts(res.data);
        setError(false);
        setLoading(false);
      } catch (err) {
        console.error("Error fetching products:", err);
        setError(true);
        setLoading(false);
      }
    };
    getProducts();
  }, [cat, searchQuery]);

  const categories = [
    "ALL",
    "BASICS",
    "DECORATION",
    "HOME DECOR",
    "LIGHTING",
    "VASES",
  ];

  const renderStars = (rating = 5) => {
    const stars = [];
    for (let i = 1; i <= 5; i++) {
      stars.push(<BiSolidStar key={i} className="text-[#EABE12] text-xs" />);
    }
    return stars;
  };

  return (
    <div className="bg-white relative">
      <div className="px-6 md:px-20 pt-10 pb-20 flex flex-col md:row gap-10 ">
        {/* sidebar */}
        <div className="w-full md:w-64 flex gap-10 ">
          <div className="flex ">
            <h4 className="text-xs font-bold tracking-[0.2em] Catamaran mb-6 uppercase">
              Categories
            </h4>
            <ul className="flex gap-7 text-xs text-gray-400 Catamaran px-4">
              {categories.map((c) => (
                <li
                  key={c}
                  onClick={() => setCat(c)}
                  className={`cursor-pointer hover:text-black transition-colors ${cat === c ? "text-black font-bold" : ""}`}
                >
                  {c}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/*  grid */}
        <div className="flex-1">
          {searchQuery && (
            <div className="mb-8">
              <h3 className="text-sm Catamaran text-gray-400 tracking-widest uppercase">
                Search results for:{" "}
                <span className="text-black font-bold">"{searchQuery}"</span>
              </h3>
              <button
                onClick={() => navigate("/shop")}
                className="text-[10px] font-bold tracking-[0.2em] border-b border-black pb-0.5 mt-2 hover:text-gray-500 hover:border-gray-500 transition-colors Catamaran uppercase"
              >
                Clear Search
              </button>
            </div>
          )}
          {loading ? (
            <div className="flex justify-center items-center h-64">
              <p className="Catamaran text-sm text-gray-400 tracking-widest uppercase animate-pulse">
                Loading Shop...
              </p>
            </div>
          ) : error ? (
            <div className="py-20 text-center">
              <p className="Catamaran text-sm text-red-500 tracking-widest uppercase">
                Service temporairement indisponible — veuillez réessayer dans un
                instant.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-12">
              {products.length === 0 ? (
                <div className="col-span-full py-20 text-center">
                  <p className="Catamaran text-sm text-gray-400 tracking-widest uppercase">
                    No products found matching your criteria.
                  </p>
                </div>
              ) : (
                products.map((item) => (
                  <div key={item._id} className="group relative flex flex-col">
                    <div className="relative overflow-hidden  bg-[#f9f9f9]">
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
                          onClick={() =>
                            isInWishlist(item._id)
                              ? removeFromWishlist(item._id)
                              : addToWishlist(item)
                          }
                          className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors shadow-sm ${isInWishlist(item._id) ? "bg-black text-white" : "bg-white text-black hover:bg-black hover:text-white"}`}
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
                      <div className="flex justify-center gap-1 mb-2">
                        {renderStars()}
                      </div>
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
                ))
              )}
            </div>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
};

export default Shop;
