import React, { useEffect, useState } from "react";

// URL de la sonde de disponibilite (readiness) exposee par le backend :
//   <API>/health  ->  200 si la base de donnees repond, 503 sinon.
// L'API est jointe via le load balancer (ex : http://localhost:8080/api/v1).
const API_BASE =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1";
const HEALTH_URL = API_BASE.replace(/\/api\/v1\/?$/, "") + "/health";
const POLL_MS = 5000;

// Bandeau global d'indisponibilite. Interroge periodiquement le health check
// et affiche un message clair quand la base OU la couche applicative tombe.
const ServiceStatusBanner = () => {
  // "ok" | "db-down" (base indisponible) | "service-down" (appli/LB indisponible)
  const [status, setStatus] = useState("ok");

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
        // 503 : soit le backend repond "base indisponible" (JSON degraded),
        // soit HAProxy n'a plus aucune instance applicative (page HTML).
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
        // Pas de reponse du tout : le load balancer / les instances sont HS.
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
      className={`fixed bottom-0 left-0 right-0 z-[100] px-4 py-3 text-center text-xs font-bold uppercase tracking-[0.2em] text-white shadow-lg ${
        isDb ? "bg-red-600" : "bg-amber-600"
      }`}
    >
      <span className="inline-flex items-center gap-2">
        <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-white" />
        {isDb
          ? "Base de données indisponible — nouvelle tentative automatique en cours…"
          : "Service temporairement indisponible — le serveur applicatif ne répond pas…"}
      </span>
    </div>
  );
};

export default ServiceStatusBanner;
