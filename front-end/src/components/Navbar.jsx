import React, { useState, useContext, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BiMenu,
  BiSearch,
  BiUser,
  BiX,
  BiChevronRight,
  BiLogoTwitter,
  BiLogoInstagram,
  BiLogoFacebook,
  BiUserCircle,
  BiSolidUserAccount,
  BiLogOut,
  BiHeart,
} from "react-icons/bi";
import AuthModal from "./AuthModal";
import { CartContext } from "../context/CartContext";
import { WishlistContext } from "../context/WishlistContext";
import { AuthContext } from "../context/AuthContext";

const Navbar = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const { cartTotal } = useContext(CartContext);
  const { wishlistCount } = useContext(WishlistContext);
  const { user, logout, isAuthModalOpen, openAuthModal, closeAuthModal } =
    useContext(AuthContext);
  const [cartCount, setCartCount] = useState(0);
  const navigate = useNavigate();
  const storedCart = JSON.parse(localStorage.getItem("cart")) || [];

  useEffect(() => {
    setCartCount(storedCart.length);
  }, [storedCart.length]);

  const handleLogout = () => {
    logout();
    setIsOpen(false);
    navigate("/");
  };

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/shop?search=${searchQuery.trim()}`);
      setIsSearchOpen(false);
      setSearchQuery("");
    }
  };

  const menuLinks = [
    { name: "HOME", path: "/" },
    { name: "SHOP", path: "/shop" },
    { name: "PAGES", path: "/what-we-do" },
    { name: "ABOUT US", path: "/about-us" },
    { name: "CART", path: "/cart" },
    { name: "CHECKOUT", path: "/checkout" },
    { name: "MY ACCOUNT", path: "/my-account" },
    { name: "WHISHLIST", path: "/wishlist" },
  ];

  const handleMobileLogin = () => {
    setIsOpen(false);
    openAuthModal();
  };

  return (
    <>
      <section className="w-full h-20 px-6 md:px-0 flex items-center justify-between md:justify-around bg-white  z-40 tracking-[0.2em] sticky top-0 ">
        {/* Left */}
        <div className="hidden md:flex gap-7">
          {menuLinks.slice(0, 4).map((link) =>
            link.name === "PAGES" ? (
              <div key={link.name} className="relative group flex items-center">
                <button className="Catamaran text-xs font-semibold hover:text-gray-500 transition-colors uppercase flex items-center gap-1">
                  {link.name}
                </button>

                {/* Pages Dropdown */}
                <div className="absolute top-full left-0 mt-0 w-48 bg-[#222222] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 z-50 py-4 shadow-xl">
                  <div className="flex flex-col">
                    <Link
                      to="/shop"
                      className="px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      Shop
                    </Link>
                    <Link
                      to="/about-us"
                      className="px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      About Us
                    </Link>
                    <Link
                      to="/what-we-do"
                      className="px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      What We Do
                    </Link>
                    <Link
                      to="/wishlist"
                      className="px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      Wishlist
                    </Link>
                    <Link
                      to="/cart"
                      className="px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      Cart
                    </Link>
                    <Link
                      to="/checkout"
                      className="px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      Checkout
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <Link
                key={link.name}
                to={link.path}
                className="Catamaran text-xs font-semibold hover:text-gray-500 transition-colors"
              >
                {link.name}
              </Link>
            ),
          )}
        </div>

        {/* Logo */}
        <Link
          to="/"
          className="flex-1 md:flex-none flex justify-start md:justify-center"
        >
          <img
            src="/assets/images/logo.png"
            alt="Logo"
            className="w-24 md:w-28"
          />
        </Link>

        {/* right */}
        <div className="flex gap-2 md:gap-5 items-center">
          <div className="hidden md:flex gap-4 items-center">
            <Link
              to="/cart"
              className="flex gap-1 items-center hover:text-gray-500 transition-colors"
            >
              <span className="Catamaran text-xs font-semibold uppercase ">
                Cart
              </span>
              <span className="text-sm  tracking-widest text-gray-500 Catamaran">
                ({cartCount})
              </span>
            </Link>

            {user ? (
              <div className="relative group flex items-center gap-4">
                <Link
                  to="/my-account"
                  className="flex items-center gap-2 text-[11px] font-bold Catamaran uppercase tracking-widest text-gray-700 hover:text-gray-500 transition-colors"
                >
                  <BiUserCircle className="text-2xl" /> {user.username}
                  <svg
                    className="w-3 h-3 ml-1 transition-transform group-hover:rotate-180 "
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M19 9l-7 7-7-7"
                    />
                  </svg>
                </Link>

                {/* Dropdown */}
                <div className="absolute top-full right-0 mt-0 w-48 bg-[#222222] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 z-50 py-4 shadow-xl">
                  <div className="flex flex-col">
                    <Link
                      to="/my-account"
                      className="px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      My Account
                    </Link>
                    <Link
                      to="/edit-profile"
                      className="px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      Edit Profile
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="text-left px-8 py-3 text-[11px] font-bold Catamaran uppercase tracking-widest text-[#999999] hover:text-white transition-colors"
                    >
                      Log Out
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                onClick={openAuthModal}
                className="flex gap-2 items-center hover:text-gray-500 transition-colors "
              >
                <BiUser className="text-xl" />
                <span className="Catamaran text-xs font-semibold uppercase">
                  Login
                </span>
              </button>
            )}
            <div className="relative group">
              <BiSearch
                className="cursor-pointer hover:text-gray-500 text-xl transition-colors"
                onClick={() => setIsSearchOpen(!isSearchOpen)}
              />
              {/* Desktop Search Overlay */}
              <div
                className={`absolute right-0 top-full mt-4 bg-white shadow-xl border border-gray-100 p-4 transition-all duration-300 z-50 ${
                  isSearchOpen
                    ? "opacity-100 visible translate-y-0"
                    : "opacity-0 invisible -translate-y-2"
                }`}
              >
                <form
                  onSubmit={handleSearch}
                  className="flex items-center w-64"
                >
                  <input
                    type="text"
                    placeholder="SEARCH PRODUCTS..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-transparent border-b-2 border-black text-[10px] Catamaran font-bold tracking-widest focus:outline-none py-2 uppercase"
                    autoFocus={isSearchOpen}
                  />
                  <button type="submit" className="ml-2">
                    <BiSearch className="text-lg hover:text-gray-500 transition-colors" />
                  </button>
                </form>
              </div>
            </div>
            <Link
              to="/wishlist"
              className="flex items-center gap-1 hover:text-gray-500 transition-colors"
            >
              <BiHeart className="text-xl" />
              <span className="text-sm tracking-widest text-gray-500 Catamaran">
                ({wishlistCount})
              </span>
            </Link>
          </div>

          <div
            className="flex items-center gap-2 cursor-pointer hover:text-gray-500"
            onClick={() => setIsOpen(true)}
          >
            <BiMenu className="text-2xl" />
          </div>
        </div>
      </section>

      {/* Sidebar*/}
      <div
        className={`fixed inset-0 bg-black/50 z-50 transition-opacity duration-300 ${
          isOpen ? "opacity-100 visible" : "opacity-0 invisible"
        }`}
        onClick={() => setIsOpen(false)}
      ></div>

      <div
        className={`fixed top-0 right-0 h-full w-[80%] md:w-md bg-[#111111] z-50 transform transition-transform duration-500 ease-in-out px-10 md:px-16 py-20 flex flex-col ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <button
          className="absolute top-8 right-8 text-white text-3xl hover:text-gray-400 transition-colors"
          onClick={() => setIsOpen(false)}
        >
          <BiX />
        </button>

        <div className="md:hidden flex flex-col gap-8 mt-10">
          <form
            onSubmit={handleSearch}
            className="flex items-center border-b border-gray-700 pb-2"
          >
            <input
              type="text"
              placeholder="SEARCH..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-transparent text-white text-lg Catamaran tracking-widest focus:outline-none uppercase"
            />
            <button type="submit">
              <BiSearch className="text-white text-2xl" />
            </button>
          </form>
          {menuLinks.map((link) => (
            <Link
              key={link.name}
              to={link.path}
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between text-white text-2xl font-light Catamaran tracking-widest hover:text-gray-400 transition-colors group"
            >
              <span>{link.name}</span>
              <BiChevronRight className="text-gray-600 group-hover:text-white transition-colors" />
            </Link>
          ))}
          {user ? (
            <button
              onClick={handleLogout}
              className="flex items-center justify-between text-white text-2xl font-light Catamaran tracking-widest hover:text-gray-400 transition-colors group"
            >
              <span>LOGOUT</span>
              <BiChevronRight className="text-gray-600 group-hover:text-white transition-colors" />
            </button>
          ) : (
            <button
              onClick={handleMobileLogin}
              className="flex items-center justify-between text-white text-2xl font-light Catamaran tracking-widest hover:text-gray-400 transition-colors group"
            >
              <span>LOGIN</span>
              <BiChevronRight className="text-gray-600 group-hover:text-white transition-colors" />
            </button>
          )}
        </div>

        <div className="hidden md:flex flex-col items-center justify-center h-full text-center">
          <span className="text-gray-400 text-[17px] tracking-[0.2em] font-bold mb-8 Catamaran ">
            WELCOME
          </span>
          <p className="text-gray-400 text-2xl leading-relaxed Catamaran font-light max-w-md">
            Advertising is the way great brands get to be great brands.
          </p>
        </div>

        <div className="hidden md:flex flex-col items-center gap-6 mt-auto">
          <span className="text-gray-400 text-[10px] tracking-[0.2em] font-bold Catamaran">
            WE ARE AWESOME FOLLOW US
          </span>
          <div className="flex gap-6 text-white text-xl">
            <a href="#" className="hover:text-gray-400 transition-colors">
              <BiLogoTwitter />
            </a>
            <a href="#" className="hover:text-gray-400 transition-colors">
              <BiLogoInstagram />
            </a>
            <a href="#" className="hover:text-gray-400 transition-colors">
              <BiLogoFacebook />
            </a>
          </div>
        </div>
      </div>

      {/* Auth*/}
      <AuthModal isOpen={isAuthModalOpen} onClose={closeAuthModal} />
    </>
  );
};

export default Navbar;
