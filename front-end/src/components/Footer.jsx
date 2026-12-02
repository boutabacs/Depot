import React from "react";
import { Link } from "react-router-dom";
import {
  BiLogoTwitter,
  BiLogoInstagram,
  BiLogoFacebook,
  BiChevronUp,
} from "react-icons/bi";

const Footer = ({ variant = "white" }) => {
  const isBlack = variant === "black";

  const footerSections = [
    {
      title: "CUSTOMER SERVICE",
      links: [
        { name: "Help & Contact Us", path: "/contact" },
        { name: "Returns & Refunds", path: "#" },
        { name: "Online Stores", path: "#" },
        { name: "Terms & Conditions", path: "#" },
      ],
    },
    {
      title: "COMPANY",
      links: [
        { name: "What We Do", path: "/what-we-do" },
        { name: "Available Services", path: "#" },
        { name: "Latest Posts", path: "#" },
        { name: "FAQs", path: "/faq" },
      ],
    },
    {
      title: "SOCIAL MEDIA",
      links: [
        { name: "Twitter", path: "#" },
        { name: "Instagram", path: "#" },
        { name: "Tumblr", path: "#" },
        { name: "Pinterest", path: "#" },
      ],
    },
    {
      title: "PROFILE",
      links: [
        { name: "My Account", path: "/my-account" },
        { name: "Checkout", path: "/checkout" },
        { name: "Order Tracking", path: "#" },
        { name: "Help & Support", path: "#" },
      ],
    },
  ];

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer
      className={`${isBlack ? "bg-black text-white" : "bg-white text-black"
      } pt-24 pb-8 px-6 md:px-20 relative transition-colors duration-300`}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-12 mb-16">
        {footerSections.map((section) => (
          <div key={section.title} className="flex flex-col gap-5">
            <h4
              className={`text-[16px] font-light Catamaran uppercase ${
                isBlack ? "text-white" : "text-[#080808]"
              }`}
            >
              {section.title}
            </h4>
            <ul className="flex flex-col gap-2">
              {section.links.map((link) => (
                <li key={link.name}>
                  <Link
                    to={link.path}
                    className={`text-xs md:text-sm transition-colors Catamaran font-light ${
                      isBlack
                        ? "text-gray-400 hover:text-white"
                        : "text-gray-400 hover:text-black"
                    }`}
                  >
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* back button */}
      <button
        onClick={scrollToTop}
        className={`absolute right-6 md:right-10 bottom-24 p-3 transition-colors hidden md:block ${
          isBlack
            ? "bg-white text-black hover:bg-gray-200"
            : "bg-black text-white hover:bg-gray-800"
        }`}
      >
        <BiChevronUp className="text-2xl" />
      </button>

      {/* bottom bar */}
      <div
        className={`pt-6 border-t flex flex-col md:flex-row justify-between items-center gap-6 ${
          isBlack ? "border-gray-800" : "border-gray-100"
        }`}
      >
        <p className="text-[10px] md:text-xs text-gray-400 Catamaran font-light tracking-wide">
          © 2021 Qode Interactive, All Rights Reserved
        </p>

        <div className="flex items-center gap-6">
          <span className="text-[10px] md:text-xs text-gray-400 Catamaran font-bold tracking-widest uppercase">
            Follow Us
          </span>
          <div
            className={`flex gap-6 ${isBlack ? "text-white" : "text-black"}`}
          >
            <a href="#" className="hover:text-gray-500 transition-colors">
              <BiLogoTwitter className="text-lg" />
            </a>
            <a href="#" className="hover:text-gray-500 transition-colors">
              <BiLogoInstagram className="text-lg" />
            </a>
            <a href="#" className="hover:text-gray-500 transition-colors">
              <BiLogoFacebook className="text-lg" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
