import React, { useState, useEffect, useRef } from "react";
import { loadStripe } from "@stripe/stripe-js";

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY);

const StripePayment = ({ onPaymentSuccess, amount, clientSecret }) => {
  const [stripe, setStripe] = useState(null);
  const [elements, setElements] = useState(null);
  const [error, setError] = useState(null);
  const [processing, setProcessing] = useState(false);
  const paymentElementRef = useRef(null);
  const paymentElementMountedRef = useRef(false);

  useEffect(() => {
    const initStripe = async () => {
      if (!clientSecret || !paymentElementRef.current || paymentElementMountedRef.current) return;

      const stripeInstance = await stripePromise;
      setStripe(stripeInstance);

      const elementsInstance = stripeInstance.elements({
        clientSecret,
        appearance: {
          theme: "stripe",
          variables: {
            colorPrimary: "#000000",
            colorBackground: "#ffffff",
            colorText: "#000000",
            colorDanger: "#df1b41",
            fontFamily: "Catamaran, sans-serif",
            spacingUnit: "4px",
            borderRadius: "6px",
          },
        },
      });

      const paymentElement = elementsInstance.create("payment", {
        layout: "tabs",
      });

      paymentElement.mount(paymentElementRef.current);
      setElements(elementsInstance);
      paymentElementMountedRef.current = true;
    };

    initStripe();
  }, [clientSecret]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setProcessing(true);
    setError(null);

    if (!stripe || !elements) {
      setProcessing(false);
      return;
    }

    const { error: submitError } = await elements.submit();
    if (submitError) {
      setError(submitError.message);
      setProcessing(false);
      return;
    }

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/order-success`,
      },
      redirect: "if_required",
    });

    if (error) {
      setError(error.message);
      setProcessing(false);
    } else if (paymentIntent.status === "succeeded") {
      onPaymentSuccess(paymentIntent);
    }
  };

  if (!clientSecret) {
    return (
      <div className="text-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-black mx-auto"></div>
        <p className="mt-4 text-sm text-gray-600">
          Chargement du formulaire de paiement...
        </p>
      </div>
    );
  }

  return (
    <div className="stripe-payment">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div ref={paymentElementRef} className="min-h-[100px]">
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={processing || !stripe || !elements}
          className="w-full bg-black text-white py-4 text-sm font-bold tracking-widest uppercase hover:bg-gray-900 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
        >
          {processing ? (
            <span className="flex items-center justify-center">
              <svg
                className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                ></circle>
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              Traitement...
            </span>
          ) : (
            `Payer $${amount.toFixed(2)}`
          )}
        </button>
      </form>
    </div>
  );
};

export default StripePayment;
