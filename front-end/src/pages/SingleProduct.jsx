import React, { useState, useEffect, useContext } from "react";
import {
  BiStar,
  BiSolidStar,
  BiHeart,
  BiChevronLeft,
  BiChevronRight,
} from "react-icons/bi";
import { useParams, Link } from "react-router-dom";
import Footer from "../components/Footer";
import { publicRequest } from "../api/axios";
import { CartContext } from "../context/CartContext";
import { WishlistContext } from "../context/WishlistContext";
import { AuthContext } from "../context/AuthContext";
import { getAvailable, isSoldOut } from "../utils/stock";

const SingleProduct = () => {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState("description");
  const { addToCart } = useContext(CartContext);
  const { isInWishlist, addToWishlist, removeFromWishlist } =
    useContext(WishlistContext);
  const { user, openAuthModal } = useContext(AuthContext);

  const handleAddToCart = () => {
    if (isSoldOut(product)) return;
    if (!user) {
      openAuthModal();
      return;
    }
    addToCart(product, quantity);
  };

  const handleAddToWishlist = () => {
    if (!user) {
      openAuthModal();
      return;
    }
    addToWishlist(product);
  };

  useEffect(() => {
    const getProduct = async () => {
      try {
        const res = await publicRequest.get("/product/find/" + id);
        setProduct(res.data);
        setLoading(false);
      } catch (err) {
        try {
          const res = await publicRequest.get("/product");
          const found = res.data.find((p) => p._id === id);
          setProduct(found);
          setLoading(false);
        } catch (e) {
          console.error(e);
          setLoading(false);
        }
      }
    };
    getProduct();
  }, [id]);

  if (loading)
    return (
      <div className="p-20 text-center Catamaran uppercase tracking-widest animate-pulse">
        Loading Product...
      </div>
    );
  if (!product)
    return (
      <div className="p-20 text-center Catamaran uppercase tracking-widest">
        Product not found
      </div>
    );

  const available = getAvailable(product);
  const soldOut = isSoldOut(product);
  const maxQuantity = available !== undefined ? Math.max(1, available) : undefined;

  return (
    <div className="bg-white">
      <div className="px-6 md:px-20 py-10 text-[10px] md:text-xs text-gray-400 Catamaran tracking-widest uppercase">
        Home / Shop / {product.categories?.join(", ")} / {product.title}
      </div>

      <div className="px-6 md:px-20 flex flex-col md:flex-row gap-16 mb-24">
        {/* Left */}
        <div className="flex gap-4 w-full md:w-1/2">
          <div className="flex-1 bg-[#F3F3F3] relative aspect-square overflow-hidden">
            <img
              src={product.img}
              alt={product.title}
              className="w-full h-full object-cover"
            />
            {soldOut && (
              <span className="absolute top-4 left-4 bg-black text-white text-[10px] px-2 py-1 font-bold tracking-widest uppercase">
                Sold Out
              </span>
            )}
          </div>
        </div>

        {/* Right*/}
        <div className="w-full md:w-1/2 flex flex-col">
          <h1 className="text-2xl md:text-3xl font-bold tracking-widest Catamaran uppercase mb-4">
            {product.title}
          </h1>
          <span className="text-xl text-gray-400 Catamaran font-light mb-8">
            ${product.price}
          </span>
          {soldOut && (
            <span className="text-[10px] font-bold tracking-widest Catamaran uppercase text-red-500 -mt-4 mb-8">
              Out of stock
            </span>
          )}

          <div className="flex items-center gap-2 mb-6">
            <div className="flex text-[#EABE12] text-xs">
              <BiSolidStar />
              <BiSolidStar />
              <BiSolidStar />
              <BiSolidStar />
              <BiSolidStar />
            </div>
            <span className="text-[10px] text-gray-400 Catamaran uppercase tracking-widest">
              (1 customer review)
            </span>
          </div>

          <p className="text-sm text-gray-400 leading-relaxed Catamaran font-light mb-10 max-w-[450]">
            {product.desc}
          </p>

          <div className="flex items-center gap-4 mb-10">
            <div className="flex items-center border border-gray-100 h-12 px-4">
              <span className="text-[10px] text-gray-400 Catamaran mr-8 uppercase">
                Quantity
              </span>
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="hover:text-black transition-colors"
                >
                  <BiChevronLeft />
                </button>
                <span className="text-xs Catamaran font-bold">{quantity}</span>
                <button
                  onClick={() =>
                    setQuantity(
                      maxQuantity
                        ? Math.min(maxQuantity, quantity + 1)
                        : quantity + 1,
                    )
                  }
                  disabled={maxQuantity ? quantity >= maxQuantity : false}
                  className="hover:text-black transition-colors disabled:text-gray-300 disabled:cursor-not-allowed"
                >
                  <BiChevronRight />
                </button>
              </div>
            </div>
            <button
              onClick={handleAddToCart}
              disabled={soldOut}
              className={`px-10 h-12 text-[10px] font-bold tracking-widest Catamaran uppercase transition-colors ${
                !soldOut
                  ? "bg-black text-white hover:bg-gray-800"
                  : "bg-gray-200 text-gray-400 cursor-not-allowed"
              }`}
            >
              {soldOut ? "Sold out" : "Add to cart"}
            </button>
          </div>

          <div
            className="flex items-center gap-2 mb-12 cursor-pointer group w-fit"
            onClick={handleAddToWishlist}
          >
            <BiHeart className="text-lg group-hover:text-black transition-colors" />
            <span className="text-[10px] font-bold tracking-widest Catamaran uppercase">
              Add to wishlist
            </span>
          </div>

          <div className="flex flex-col gap-2 pt-8 border-t border-gray-100 text-[10px] text-gray-400 Catamaran tracking-widest uppercase">
            <span>SKU: {product._id.substring(0, 8)}</span>
            <span>Categories: {product.categories?.join(", ")}</span>
          </div>
        </div>
      </div>
      <Footer variant="black" />
    </div>
  );
};

export default SingleProduct;
