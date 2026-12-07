import React, { useEffect, useState } from "react";

// URL de la sonde de disponibilite (readiness) exposee par le backend :
//   <API>/health  ->  200 si la base de donnees repond, 503 sinon.
// L'API est jointe via le load balancer (ex : http://localhost:8080/api/v1).
const API_BASE =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1";
const HEALTH_URL = API_BASE.replace(/\/api\/v1\/?$/, "") + "/health";
const POLL_MS = 5000;

// Bandeau global d'indisponibilite pour le dashboard admin.
const ServiceStatusBanner = () => {
  const [status, setStatus] = useState("ok"); // "ok" | "db-down" | "service-down"

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      try {
        const res = await fetch(HEALTH_URL, { cache: "no-store" });
        if (cancelled) return;
        if (res.ok) {
          setStatus("ok");
          return;
        }
        let body = null;
        try {
          body = await res.json();
        } catch (_) {
          body = null;
        }
        if (body && body.db && body.db.connected === false) {
          setStatus("db-down");
        } else {
          setStatus("service-down");
        }
      } catch (_) {
        if (!cancelled) setStatus("service-down");
      }
    };

    check();
    const id = setInterval(check, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  if (status === "ok") return null;

  const isDb = status === "db-down";

  return (
    <div
      role="alert"
      className={`fixed bottom-0 left-0 right-0 z-[100] px-4 py-3 text-center text-sm font-semibold text-white shadow-lg ${
        isDb ? "bg-red-600" : "bg-amber-600"
      }`}
    >
      {isDb
        ? "Base de données indisponible — nouvelle tentative automatique en cours…"
        : "Service temporairement indisponible — le serveur applicatif ne répond pas…"}
    </div>
  );
};

export default ServiceStatusBanner;
