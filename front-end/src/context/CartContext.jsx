import React, { createContext, useState, useEffect } from "react";
import { getAvailable } from "../utils/stock";

export const CartContext = createContext();

export const CartProvider = ({ children }) => {
  const [cartItems, setCartItems] = useState(() => {
    const localData = localStorage.getItem("cart");
    return localData ? JSON.parse(localData) : [];
  });

  useEffect(() => {
    localStorage.setItem("cart", JSON.stringify(cartItems));
  }, [cartItems]);

  const addToCart = (product, quantity = 1) => {
    const available = getAvailable(product);
    // Produit en rupture : on n'ajoute rien au panier.
    if (available !== undefined && available <= 0) return;

    setCartItems((prevItems) => {
      const cap = (qty) =>
        available !== undefined ? Math.min(qty, available) : qty;

      const isProductInCart = prevItems.find((item) => item._id === product._id);
      if (isProductInCart) {
        const nextQuantity = cap(isProductInCart.quantity + quantity);
        // Déjà au maximum disponible : aucun changement.
        if (nextQuantity <= isProductInCart.quantity) return prevItems;
        return prevItems.map((item) =>
          item._id === product._id
            ? { ...item, quantity: nextQuantity }
            : item
        );
      }

      const initialQuantity = cap(quantity);
      if (initialQuantity <= 0) return prevItems;
      return [...prevItems, { ...product, quantity: initialQuantity }];
    });
  };

  const removeFromCart = (id) => {
    setCartItems((prevItems) => prevItems.filter((item) => item._id !== id));
  };

  const updateQuantity = (id, quantity) => {
    setCartItems((prevItems) =>
      prevItems.map((item) =>
        item._id === id ? { ...item, quantity: Math.max(1, quantity) } : item
      )
    );
  };

  const clearCart = () => {
    setCartItems([]);
  };

  const cartTotal = cartItems.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );

  const cartCount = cartItems.reduce((count, item) => count + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        cartTotal,
        cartCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
