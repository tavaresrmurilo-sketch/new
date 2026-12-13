"use client";

import { useEffect } from "react";
import { detectSource, SOURCE_COOKIE, SOURCE_COOKIE_MAX_AGE } from "@/lib/landing/source";

function readCookie(name: string): string | null {
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null;
}

/** Contagem anônima (sem identificar quem visitou): uma por aba, só de navegadores de verdade. */
function send(event: "visita" | "cta", source: string): void {
  if (navigator.webdriver) return; // navegadores automatizados (robôs e testes) não contam
  const body = JSON.stringify({ e: event, o: source });
  if (!navigator.sendBeacon?.("/api/metricas/landing", body)) {
    void fetch("/api/metricas/landing", { method: "POST", body, keepalive: true }).catch(() => {});
  }
}

/**
 * Guarda de onde a pessoa veio (só a categoria: google, instagram, whatsapp, indicação...) num
 * cookie próprio do app, lido no cadastro e apagado depois dele. Na página inicial, também conta
 * a visita e os cliques nos botões marcados com data-cta.
 */
export function OriginTracker({ countVisit = false }: { countVisit?: boolean }) {
  useEffect(() => {
    const detected = detectSource(new URL(window.location.href), document.referrer);
    const saved = readCookie(SOURCE_COOKIE);
    // Última origem que não seja "acesso direto" (um retorno direto não apaga a campanha anterior).
    if (detected && (detected !== "direto" || !saved)) {
      const secure = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${SOURCE_COOKIE}=${encodeURIComponent(detected)}; Max-Age=${SOURCE_COOKIE_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
    }
    const source = readCookie(SOURCE_COOKIE) ?? detected ?? "direto";
    if (countVisit) {
      try {
        if (!sessionStorage.getItem("p27-visita")) {
          sessionStorage.setItem("p27-visita", "1");
          send("visita", source);
        }
      } catch {
        // Navegação privada sem sessionStorage: não conta (melhor faltar do que duplicar).
      }
    }
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest("a[data-cta]") : null;
      if (target && countVisit) send("cta", source);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [countVisit]);
  return null;
}
