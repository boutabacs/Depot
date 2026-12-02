import React, { useState, useEffect } from "react";
import Footer from "../components/Footer";

const AboutUs = () => {
  const [activeTab, setActiveTab] = useState("about");
  const [index, setIndex] = useState(0);

  // useEffect(() => {
  //   const intervale = setInterval(() => {
  //     setIndex((prev) => (prev >= reviews.length - 1 ? 0 : prev + 1));
  //   }, 3000);

  //   return () => clearInterval(intervale);
  // }, []);

  const reviews = [
    {
      text: "The quality of the products at Depot Store is unmatched. I've been a loyal customer for years and the attention to detail in every piece is simply incredible. Highly recommended for anyone looking for authentic decor.",
      author: "MASON ROBINSON",
      role: "Analyst",
    },
    {
      text: "Exceptional service and beautiful aesthetics. The team really knows how to curate a collection that speaks to modern home decor trends while maintaining a timeless feel. My living room has never looked better!",
      author: "CHRISTINE CLARK",
      role: "Ux Designer",
    },
    {
      text: "Fast shipping and perfect packaging. Every item arrived in pristine condition. It's rare to find an online store that cares so much about the customer experience from start to finish.",
      author: "JAMES WILSON",
      role: "Marketing Manager",
    },
  ];

  const tabContent = {
    about: {
      title: "About Us",
      text: "At Depot Store, we believe that your home should be a reflection of your personality and a sanctuary for your soul. We carefully curate a collection of unique, high-quality home decor items that blend modern design with timeless elegance. Our mission is to help you create spaces that inspire joy, comfort, and creativity, while supporting local craftsmanship and sustainable practices.",
    },
    services: {
      title: "Our Services",
      text: "We offer a wide range of services to help you create the perfect home. From personalized interior design consultations to worldwide express shipping, our goal is to provide a seamless experience. Our dedicated team is always ready to assist you in choosing the best pieces for your space, ensuring quality and satisfaction in every interaction.",
    },
    history: {
      title: "Our History",
      text: "Founded in 2010, Depot Store began as a small boutique in the heart of Casablanca. Over the last decade, we have grown into a leading destination for home decor enthusiasts. Our journey has been defined by a passion for craftsmanship and a commitment to bringing unique, handcrafted items from local artisans to a global audience.",
    },
  };

  return (
    <div className="min-h-screen bg-white">
      {/* banner */}
      <div className="relative h-100 w-full overflow-hidden">
        <img
          src="/assets/images/About-Us.jpg"
          alt="Checkout Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center">
            About Us
          </h1>
        </div>
      </div>

      {/* main content */}
      <div className="max-w-7xl mx-auto px-6 py-24">
        <div className="flex flex-col md:flex-row gap-16 items-start">
          <div className="w-full md:w-1/2">
            <div className="border border-black p-1">
              <img
                src="/assets/images/depotabout.jpg"
                alt="Depot Store"
                className="w-full h-auto object-cover"
              />
            </div>
          </div>

          {/* tabs */}
          <div className="w-full md:w-1/2 space-y-10">
            <div className="flex border border-gray-100">
              {["about us", "services", "history"].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab.split(" ")[0])}
                  className={`flex-1 py-6 text-[11px] font-bold tracking-[0.2em] uppercase transition-all border-r border-gray-100 last:border-r-0 ${
                    activeTab === tab.split(" ")[0]
                      ? "bg-black text-white"
                      : "bg-white text-black hover:bg-gray-50"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="space-y-6">
              <h3 className="text-xl font-bold tracking-widest uppercase Montserrat">
                {tabContent[activeTab].title}
              </h3>
              <p className="text-gray-400 text-[15px] leading-[1.8] font-light Montserrat">
                {tabContent[activeTab].text}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* what they're saying */}
      <div className="bg-[#f9f9f9] py-32">
        <div className="max-w-4xl mx-auto px-6 text-center space-y-12">
          <h2 className="text-xl font-bold tracking-[0.2em] uppercase Montserrat">
            What They're Saying
          </h2>

          <div className="w-full px-12 group relative">
            <div className="flex justify-center gap-4 mb-8">
              <button
                onClick={() =>
                  setIndex((prev) => (prev === 0 ? reviews.length - 1 : prev - 1))
                }
                className="text-3xl text-gray-300 hover:text-black transition-colors"
              >
                ←
              </button>
              <button
                onClick={() =>
                  setIndex((prev) => (prev === reviews.length - 1 ? 0 : prev + 1))
                }
                className="text-3xl text-gray-300 hover:text-black transition-colors"
              >
                →
              </button>
            </div>
            
            <div className="space-y-8 animate-fadeIn">
              <p className="text-gray-400 text-lg leading-[1.8] font-light Montserrat min-h-[120px]">
                "{reviews[index].text}"
              </p>
              <div className="space-y-2">
                <h4 className="text-xs font-bold tracking-[0.2em] uppercase">
                  {reviews[index].author}
                </h4>
                <p className="text-[11px] text-gray-400 tracking-widest">
                  {reviews[index].role}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Footer variant="black" />
    </div>
  );
};

export default AboutUs;
