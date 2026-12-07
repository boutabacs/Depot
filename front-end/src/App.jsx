import React, { useContext } from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import ServiceStatusBanner from "./components/ServiceStatusBanner";
import Home from "./pages/Home";
import Shop from "./pages/Shop";
import SingleProduct from "./pages/SingleProduct";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import MyAccount from "./pages/MyAccount";
import AboutUs from "./pages/AboutUs";
import Wishlist from "./pages/Wishlist";
import WhatCanWeDo from "./pages/WhatCanWeDo";
import EditProfile from "./pages/EditProfile";
import OrderSuccess from "./pages/OrderSuccess";
import FAQ from "./pages/FAQ";
import ContactUs from "./pages/ContactUs";
import { AuthContext } from "./context/AuthContext";

const App = () => {
  const { user } = useContext(AuthContext);

  return (
    <Router>
      <div>
        <ServiceStatusBanner />
        <Navbar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/product/:id" element={<SingleProduct />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/my-account" element={<MyAccount />} />
          <Route path="/about-us" element={<AboutUs />} />
          <Route path="/wishlist" element={<Wishlist />} />
          <Route path="/what-we-do" element={<WhatCanWeDo />} />
          <Route
            path="/edit-profile"
            element={<EditProfile currentUser={user} />}
          />
          <Route path="/order-success" element={<OrderSuccess />} />
          <Route path="/faq" element={<FAQ />} />
          <Route path="/contact" element={<ContactUs />} />
        </Routes>
      </div>
    </Router>
  );
};

export default App;
