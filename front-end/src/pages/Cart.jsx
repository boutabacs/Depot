

import React, { useContext } from "react";
import { Link } from "react-router-dom";
import { BiX, BiChevronLeft, BiChevronRight } from "react-icons/bi";
import Footer from "../components/Footer";
import { CartContext } from "../context/CartContext";

const Cart = () => {
  const { cartItems, removeFromCart, updateQuantity, cartTotal } = useContext(CartContext);

  return (
    <div className="bg-white">
      {/* banner */}
      <div className="relative w-full overflow-hidden">
        <img
          src="/assets/images/cart.jpg"
          alt="Cart Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center">
            Shopping Cart
          </h1>
        </div>
      </div>

      <div className="px-6 md:px-20 py-20 flex flex-col lg:flex-row gap-16">
        {/* Left */}
        <div className="flex-1">
          {cartItems.length === 0 ? (
            <div className="text-center py-20">
              <h2 className="text-2xl font-bold tracking-widest Catamaran uppercase mb-8">
                Your cart is empty
              </h2>
              <Link 
                to="/shop" 
                className="bg-black text-white px-10 py-4 text-[10px] font-bold tracking-widest Catamaran uppercase hover:bg-gray-900 transition-colors"
              >
                Return to Shop
              </Link>
            </div>
          ) : (
            <>
              <h2 className="text-xl font-bold tracking-widest Catamaran uppercase mb-10">
                Cart Items
              </h2>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs md:text-sm font-bold tracking-widest text-gray-400 Catamaran uppercase">
                      <th className="pb-6 text-left">Product</th>
                      <th className="pb-6 text-left">Price</th>
                      <th className="pb-6 text-center">Quantity</th>
                      <th className="pb-6 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cartItems.map((item) => (
                      <tr key={item._id} className="border-b border-gray-100">
                        <td className="py-8">
                          <div className="flex items-center gap-6">
                            <button 
                              onClick={() => removeFromCart(item._id)}
                              className="text-gray-300 hover:text-black transition-colors"
                            >
                              <BiX className="text-2xl" />
                            </button>
                            <div className="w-24 h-24 md:w-32 md:h-32 bg-[#F3F3F3]">
                              <img
                                src={item.img}
                                alt={item.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <span className="text-xs md:text-sm font-bold tracking-widest Catamaran max-w-[200] uppercase">
                              {item.title}
                            </span>
                          </div>
                        </td>
                        <td className="py-8">
                          <span className="text-sm md:text-base text-gray-400 Catamaran font-light">
                            ${item.price}
                          </span>
                        </td>
                        <td className="py-8">
                          <div className="flex items-center justify-center">
                            <div className="flex items-center border border-gray-100 h-12 px-4 gap-6">
                              <div className="flex items-center gap-4">
                                <button onClick={() => updateQuantity(item._id, item.quantity - 1)}>
                                  <BiChevronLeft className="text-lg" />
                                </button>
                                <span className="text-sm Catamaran font-medium">
                                  {item.quantity}
                                </span>
                                <button onClick={() => updateQuantity(item._id, item.quantity + 1)}>
                                  <BiChevronRight className="text-lg" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-8 text-right">
                          <span className="text-sm md:text-base text-black font-bold Catamaran">
                            ${(item.price * item.quantity).toFixed(2)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Right */}
        {cartItems.length > 0 && (
          <div className="w-full lg:w-96">
            <div className="bg-[#F9F9F9] p-10 flex flex-col gap-8">
              <h3 className="text-xl font-bold tracking-widest Catamaran uppercase border-b border-gray-200 pb-6">
                Cart Totals
              </h3>

              <div className="flex justify-between items-center text-sm Catamaran tracking-widest uppercase">
                <span className="text-gray-400">Subtotal</span>
                <span className="font-bold">${cartTotal.toFixed(2)}</span>
              </div>

              <div className="flex justify-between items-center text-sm Catamaran tracking-widest uppercase pt-6 border-t border-gray-200">
                <span className="text-gray-400">Shipping</span>
                <span className="text-gray-400 text-[10px]">Calculated at checkout</span>
              </div>

              <div className="flex justify-between items-center text-lg font-bold Catamaran tracking-[0.2em] uppercase pt-10">
                <span>Total</span>
                <span>${cartTotal.toFixed(2)}</span>
              </div>

              <Link 
                to="/checkout"
                className="bg-black text-white w-full py-5 text-center text-[10px] font-bold tracking-widest Catamaran uppercase hover:bg-gray-900 transition-colors mt-4"
              >
                Proceed to Checkout
              </Link>
            </div>
          </div>
        )}
      </div>
      <Footer variant="black" />
    </div>
  );
};

export default Cart;
