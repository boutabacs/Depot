import React from "react";
import Footer from "../components/Footer";

const WhatCanWeDo = () => {
  const services = [
    {
      title: "STRATEGY AND TIMING",
      desc: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. In ut ullamcorper leo, eget euismod orci.",
      img: "/assets/images/imgi_6_about-us-img-1.jpg",
    },
    {
      title: "SOCIAL INTEGRATION",
      desc: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. In ut ullamcorper leo, eget euismod orci.",
      img: "/assets/images/imgi_7_about-us-img-2.jpg",
    },
    {
      title: "SHOPPING EXPERIENCE",
      desc: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. In ut ullamcorper leo, eget euismod orci.",
      img: "/assets/images/imgi_34_about-us-img-3-768x468.jpg",
    },
  ];

  const logos = [
    "/assets/images/imgi_10_client-1h.png",
    "/assets/images/imgi_12_client-2h.png",
    "/assets/images/imgi_14_client-3h.png",
    "/assets/images/imgi_16_client-4h.png",
    "/assets/images/imgi_18_client-5h.png",
    "/assets/images/imgi_20_client-6h.png",
    "/assets/images/imgi_22_client-7h.png",
    "/assets/images/imgi_24_client-8h.png",
  ];

  return (
    <div className="min-h-screen bg-white">
      <section className="py-15 px-6 md:px-20 text-center space-y-8 bg-white">
        <h1 className="text-3xl md:text-4xl font-semoibold uppercase catamaran text-black">
          WHAT CAN WE DO FOR YOU?
        </h1>
        <p className="max-w-3xl mx-auto text-gray-400 text-lg leading-relaxed font-light Montserrat">
          Lorem ipsum dolor sit amet, consectetur adipiscing elit. In ut
          ullamcorper leo, eget euismod orci.
        </p>
      </section>

  
      <section className="max-w-7xl mx-auto px-6 pb-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 px-6">
          {services.map((service, index) => (
            <div key={index} className="space-y-8 group">
              <div className="border-2 border-black  p-1 overflow-hidden">
                <img
                  src={service.img}
                  alt={service.title}
                  className="w-full object-cover"
                />
              </div>
              <div className="space-y-4">
                <h3 className="text-sm font-bold tracking-[0.2em] uppercase Montserrat">
                  {service.title}
                </h3>
                <p className="text-gray-400 text-[15px] leading-relaxed font-light Montserrat">
                  {service.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      
      <section className="bg-white border-t border-gray-300 py-18 px-6">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-y-20 gap-x-10">
          {logos.map((logo, index) => (
            <div
              key={index}
              className="flex items-center justify-center grayscale opacity-30 hover:opacity-100 hover:grayscale-0 transition-all duration-300"
            >
              <img
                src={logo}
                alt={`Client ${index + 1}`}
                className="max-h-20 w-auto object-contain"
              />
            </div>
          ))}
        </div>
      </section>

      <Footer variant="black" />
    </div>
  );
};

export default WhatCanWeDo;
