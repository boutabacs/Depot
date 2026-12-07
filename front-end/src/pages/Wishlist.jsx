import React, { useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Footer from "../components/Footer";
import { publicRequest } from "../api/axios";
import { WishlistContext } from "../context/WishlistContext";
import { CartContext } from "../context/CartContext";
import { AuthContext } from "../context/AuthContext";
import { isSoldOut } from "../utils/stock";
import { BiX } from "react-icons/bi";

const Wishlist = () => {
  const { wishlist, removeFromWishlist } = useContext(WishlistContext);
  const { addToCart } = useContext(CartContext);
  const { user, openAuthModal } = useContext(AuthContext);
  const [liveStock, setLiveStock] = useState({});

  // La wishlist est stockée en localStorage : on recharge la disponibilité
  // réelle pour ne pas proposer l'ajout d'un produit passé en rupture.
  useEffect(() => {
    let cancelled = false;
    const loadAvailability = async () => {
      try {
        const res = await publicRequest.get("/product");
        if (cancelled) return;
        const map = {};
        (Array.isArray(res.data) ? res.data : []).forEach((p) => {
          map[p._id] = { available: p.available, inStock: p.inStock };
        });
        setLiveStock(map);
      } catch (err) {
        console.error("Error fetching availability:", err);
      }
    };
    loadAvailability();
    return () => {
      cancelled = true;
    };
  }, []);

  const withLiveStock = (item) => ({
    ...item,
    ...(liveStock[item._id] || {}),
  });

  const handleAddToCart = (item) => {
    if (isSoldOut(item)) return;
    if (!user) {
      openAuthModal();
      return;
    }
    addToCart(item, 1);
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Banner */}
      <div className="relative w-full h-[400px] overflow-hidden">
        <img
          src="/assets/images/cart.jpg"
          alt="Wishlist Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center">
            My Wishlist
          </h1>
        </div>
      </div>

      {wishlist.length === 0 ? (
        <div className="max-w-7xl mx-auto px-6 py-20">
          <div className="text-center py-20 space-y-8">
            <p className="text-gray-400 text-sm tracking-widest Montserrat italic">
              No items added to the wishlist
            </p>
            <Link
              to="/shop"
              className="inline-block bg-black text-white px-10 py-4 text-[10px] font-bold uppercase tracking-[0.2em] hover:bg-gray-800 transition-colors"
            >
              Return to Shop
            </Link>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            {/* <thead>
              <tr className="border-b border-gray-100">
                <th className="py-6 px-4"></th>
                <th className="py-6 px-4"></th>
                <th className="py-6 px-4 text-[11px] font-bold tracking-[0.2em] uppercase text-gray-400">
                  Product Name
                </th>
                <th className="py-6 px-4 text-[11px] font-bold tracking-[0.2em] uppercase text-gray-400 text-center">
                  Unit Price
                </th>
                <th className="py-6 px-4 text-[11px] font-bold tracking-[0.2em] uppercase text-gray-400 text-center">
                  Stock Status
                </th>
                <th className="py-6 px-4"></th>
              </tr>
            </thead> */}
            <tbody>
              {wishlist.map((item) => {
                const live = withLiveStock(item);
                const soldOut = isSoldOut(live);
                return (
                <tr key={item._id} className="border-b border-gray-100 ">
                  <td className="py-8 px-10 w-10">
                    <button
                      onClick={() => removeFromWishlist(item._id)}
                      className="text-gray-300 hover:text-black transition-colors px-7"
                    >
                      <BiX className="text-2xl hover:text-red-500 cursor-pointer" />
                    </button>
                  </td>
                  <td className="py-8 px-4  ">
                    <div className="bg-[#f9f9f9] p-2 w-24 h-24 md:w-32 md:h-32 flex items-center justify-center">
                      <img
                        src={item.img}
                        alt={item.title}
                        className="w-24 h-24 object-contain"
                      />
                    </div>
                  </td>

                  <td className="py-8 px-4">
                    <Link
                      to={`/product/${item._id}`}
                      className="text-sm font-bold tracking-widest uppercase hover:text-gray-500 transition-colors"
                    >
                      {item.title}
                    </Link>
                  </td>
                  <td className="py-8 px-4 text-center">
                    <span className="text-gray-400 text-sm tracking-widest">
                      ${item.price}
                    </span>
                  </td>
                  <td className="py-8 px-4 text-center">
                    <span className="text-gray-400 text-[11px] font-medium tracking-widest italic">
                      {soldOut ? "Out of stock" : "In stock"}
                    </span>
                  </td>
                  <td className="py-8 pr-20 text-right">
                    <button
                      onClick={() => handleAddToCart(live)}
                      disabled={soldOut}
                      className="text-[11px] font-bold tracking-[0.2em] uppercase hover:text-gray-500 transition-colors border-b border-black pb-1 cursor-pointer disabled:text-gray-300 disabled:border-gray-300 disabled:cursor-not-allowed"
                    >
                      {soldOut ? "Out of stock" : "Add to cart"}
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Footer variant="black" />
    </div>
  );
};

export default Wishlist;
