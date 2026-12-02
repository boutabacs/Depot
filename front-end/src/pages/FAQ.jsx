import React, { useState } from "react";
import { BiChevronDown } from "react-icons/bi";
import Footer from "../components/Footer";

const FAQ = () => {
  const [openIndex, setOpenIndex] = useState(null);

  const toggleFAQ = (index) => {
    setOpenIndex(openIndex === index ? null : index);
  };
  const faqs = [
    {
      question: "What is your return policy?",
      answer: "We offer a 30-day return policy for all unused and undamaged items. Please keep the original packaging and contact our support team to initiate a return.",
    },
    {
      question: "How long does shipping take?",
      answer: "Standard shipping usually takes 3-5 business days within the country. International shipping may take 7-14 business days depending on the destination.",
    },
    {
      question: "Do you offer international shipping?",
      answer: "Yes, we ship to over 50 countries worldwide. Shipping costs and delivery times vary by location.",
    },
    {
      question: "Can I track my order?",
      answer: "Once your order is shipped, you will receive a confirmation email with a tracking number and a link to track your package.",
    },
    {
      question: "What payment methods do you accept?",
      answer: "We accept all major credit and debit cards through Stripe, as well as Cash on Delivery (COD) for certain regions.",
    },
    {
      question: "How can I contact customer support?",
      answer: "You can reach us through our Contact Us page, or by emailing support@depotstore.com. Our team is available Monday to Friday, 9am - 6pm.",
    },
  ];

  return (
    <div className="min-h-screen bg-white">
      {/* Banner */}
      <div className="relative h-[300px] md:h-[400px] w-full overflow-hidden">
        <img
          src="/assets/images/About-Us.jpg"
          alt="FAQ Banner"
          className="w-full h-full object-cover brightness-75"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-white text-5xl md:text-6xl font-bold tracking-[0.2em] Catamaran uppercase text-center px-4">
            FAQs
          </h1>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-24">
        <h2 className="text-2xl font-bold tracking-widest Catamaran uppercase mb-12 text-center">
          Frequently Asked Questions
        </h2>

        <div className="space-y-4">
          {faqs.map((faq, index) => (
            <div
              key={index}
              className="border border-gray-100 rounded-lg overflow-hidden"
            >
              <button
                onClick={() => toggleFAQ(index)}
                className="w-full flex justify-between items-center p-6 text-left hover:bg-gray-50 transition-colors duration-300 group"
              >
                <h3 className="text-sm font-bold tracking-[0.1em] Montserrat uppercase">
                  {faq.question}
                </h3>
                <BiChevronDown
                  className={`text-2xl transition-transform duration-500 ${
                    openIndex === index ? "rotate-180" : ""
                  } text-gray-400 group-hover:text-black`}
                />
              </button>
              
              <div
                className={`transition-all duration-500 ease-in-out overflow-hidden ${
                  openIndex === index ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0"
                }`}
              >
                <div className="p-6 pt-0 text-gray-500 Catamaran font-light leading-relaxed border-t border-gray-50">
                  {faq.answer}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Footer variant="black" />
    </div>
  );
};

export default FAQ;
