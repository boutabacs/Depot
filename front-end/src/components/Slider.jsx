import React, { useEffect, useState } from "react";

const slides = [
  {
    id: 1,
    title: "THINK DIFFERENT.",
    desc: "Depot is a unique & captivating theme designed specifically for all types of shops and online stores.",
    images: ["/assets/images/slide1.png"],
  },
  {
    id: 2,
    title: "PREMIUM COMFORT.",
    desc: "One-click import feature lets you import the complete Depot demo content with a single mouse click.",
    images: ["/assets/images/slide2-1.png", "/assets/images/slide2-2.png"],
  },
  {
    id: 3,
    title: "CONTEMPORARY DESIGN.",
    desc: "A large set of beautiful & fully flexible homepage layouts lets you create your website quickly & easily.",
    images: ["/assets/images/slide3.png"],
  },
];

const Slider = () => {
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    const intervale = setInterval(() => {
      setSlideIndex((prev) => (prev >= slides.length - 1 ? 0 : prev + 1));
    }, 3000);

    return () => clearInterval(intervale);
  }, []);

  return (
    <section className="bg-white w-full py-4 md:py-6 flex items-center justify-center relative overflow-hidden min-h-[400] md:min-h-[550]">
      
      
      <div className="hidden md:flex absolute left-16.5 top-1/2 -translate-y-1/2 flex-col gap-6 z-20">
        {slides.map((slide, index) => (
          <div
            key={slide.id}
            className="flex items-center gap-4 cursor-pointer group "
            onClick={() => setSlideIndex(index)}
          >
            <span
              className={`text-[14px] font-bold tracking-[0.2em] transition-colors duration-300 Catamaran ${
                slideIndex === index ? "text-black" : "text-gray-300"
              }`}
            >
              0{slide.id}
            </span>
            <div
              className={`h-[1.5px] transition-all duration-500 ease-in-out font-bold ${
                slideIndex === index
                  ? "w-16 bg-black"
                  : "w-6 bg-gray-300 group-hover:bg-gray-400"
              }`}
            ></div>
          </div>
        ))}
      </div>

      {/* Grey container */}
      <div className="bg-[#F3F3F3] w-full md:w-[80%] h-full min-h-[400px] md:min-h-[500px] flex flex-col md:flex-row items-center px-6 md:px-20 relative ">
        
        <div className="flex flex-col-reverse md:flex-row w-full items-center h-full relative z-10">
          
          <div className="w-full md:w-1/2 flex flex-col justify-end md:pb-16 pb-8 h-full md:pl-8">
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-1000">
              <h2 className="text-2xl md:text-4xl font-bold mb-3 md:mb-4 tracking-[0.1em] Catamaran text-left text-gray-900 uppercase">
                {slides[slideIndex].title}
              </h2>
              <p className="text-[10px] md:text-xs text-gray-400 max-w-full md:max-w-[320] leading-relaxed Catamaran text-left font-light tracking-wide">
                {slides[slideIndex].desc}
              </p>
            </div>
          </div>

          <div className="w-full md:w-1/2 h-full flex items-center justify-center py-8 md:py-0">
            <div className="relative w-full h-full flex items-center justify-center animate-in fade-in zoom-in-95 duration-1000">
              {slideIndex === 1 ? (
                <div className="flex items-center gap-6 md:gap-12">
                  <img
                    src={slides[slideIndex].images[0]}
                    alt="Lamp 1"
                    className="w-28 md:w-48 drop-shadow-2xl"
                  />
                  <img
                    src={slides[slideIndex].images[1]}
                    alt="Lamp 2"
                    className="w-20 md:w-32 drop-shadow-2xl translate-y-[-20%] md:translate-y-[-30%]"
                  />
                </div>
              ) : (
                <img
                  src={slides[slideIndex].images[0]}
                  alt={slides[slideIndex].title}
                  className="max-h-[250px] md:max-h-[450px] object-contain drop-shadow-2xl"
                />
              )}
            </div>
          </div>
        </div>

        <div className="flex md:hidden absolute bottom-6 left-1/2 transform -translate-x-1/2 gap-3 z-20">
          {slides.map((_, index) => (
            <div
              key={index}
              onClick={() => setSlideIndex(index)}
              className={`w-2 h-2 rounded-full cursor-pointer transition-all duration-300 ${
                slideIndex === index ? "bg-black scale-125" : "bg-gray-300"
              }`}
            ></div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Slider;