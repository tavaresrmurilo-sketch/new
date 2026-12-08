"use client";

import { useEffect } from "react";

/** Registra o service worker (instalação como app, modo offline e notificações). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Sem service worker o app continua funcionando normalmente online.
    });
  }, []);
  return null;
}
