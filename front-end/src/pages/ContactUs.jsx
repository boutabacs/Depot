import React, { useState } from "react";
import Footer from "../components/Footer";
import { publicRequest } from "../api/axios";

const ContactUs = () => {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    try {
      await publicRequest.post("/contact", formData);
      setMessage({ type: "success", text: "Your message has been sent successfully! Our team will get back to you soon." });
      setFormData({ name: "", email: "", subject: "", message: "" });
    } catch (err) {
      console.error("Error sending message:", err);
      setMessage({ type: "error", text: "Something went wrong! Please try again later." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Banner */}
      <div className="relative h-[300px] md:h-[400px] w-full overflow-hidden">
        <img
          src="/assets/images/About-Us.jpg"
          alt="Contact Us Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center px-4">
            Help & Contact Us
          </h1>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-24">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-start">
          {/* Contact Information */}
          <div className="space-y-12">
            <div>
              <h2 className="text-2xl font-bold tracking-widest Catamaran uppercase mb-6">
                Get In Touch
              </h2>
              <p className="text-gray-500 Catamaran font-light leading-relaxed mb-8">
                Have a question or need assistance? Our dedicated support team is here to help you. Fill out the form and we'll respond as quickly as possible.
              </p>
            </div>

            <div className="space-y-6">
              <div className="flex flex-col space-y-2">
                <span className="text-[11px] font-bold tracking-[0.2em] uppercase Montserrat">
                  Our Store
                </span>
                <span className="text-sm text-gray-500 Catamaran">
                  123 Street Address, Casablanca, Morocco
                </span>
              </div>

              <div className="flex flex-col space-y-2">
                <span className="text-[11px] font-bold tracking-[0.2em] uppercase Montserrat">
                  Email Us
                </span>
                <span className="text-sm text-gray-500 Catamaran">
                  support@depotstore.com
                </span>
              </div>

              <div className="flex flex-col space-y-2">
                <span className="text-[11px] font-bold tracking-[0.2em] uppercase Montserrat">
                  Call Us
                </span>
                <span className="text-sm text-gray-500 Catamaran">
                  +212 522-XXXXXX
                </span>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div className="bg-gray-50 p-8 md:p-12 border border-gray-100">
            {message.text && (
              <div className={`mb-8 p-4 text-xs font-bold uppercase tracking-widest text-center ${
                message.type === "success" ? "bg-green-50 text-green-600 border border-green-200" : "bg-red-50 text-red-600 border border-red-200"
              }`}>
                {message.text}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="flex flex-col space-y-2">
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Your Name *"
                  required
                  className="bg-white border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Catamaran text-sm"
                />
              </div>

              <div className="flex flex-col space-y-2">
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="Your Email *"
                  required
                  className="bg-white border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Catamaran text-sm"
                />
              </div>

              <div className="flex flex-col space-y-2">
                <input
                  type="text"
                  name="subject"
                  value={formData.subject}
                  onChange={handleChange}
                  placeholder="Subject *"
                  required
                  className="bg-white border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Catamaran text-sm"
                />
              </div>

              <div className="flex flex-col space-y-2">
                <textarea
                  name="message"
                  value={formData.message}
                  onChange={handleChange}
                  placeholder="Your Message *"
                  required
                  rows="6"
                  className="bg-white border border-gray-200 p-4 focus:outline-none focus:border-black transition-colors Catamaran text-sm resize-none"
                ></textarea>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-black text-white px-10 py-5 text-[11px] font-bold uppercase tracking-[0.2em] hover:bg-gray-800 transition-all duration-300 disabled:bg-gray-400"
              >
                {loading ? "Sending..." : "Send Message"}
              </button>
            </form>
          </div>
        </div>
      </div>

      <Footer variant="black" />
    </div>
  );
};

export default ContactUs;
