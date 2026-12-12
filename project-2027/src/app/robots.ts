import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/env";

/** Só as páginas públicas são indexáveis; o app, a API e os links do profissional não. */
export default function robots(): MetadataRoute.Robots {
  const base = appUrl();
  return {
    rules: [{ userAgent: "*", allow: ["/$", "/privacidade", "/termos", "/cadastro", "/entrar"], disallow: ["/api/", "/admin", "/instrutor/", "/onboarding", "/hoje", "/agenda", "/treino", "/nutricao", "/recuperacao", "/evolucao", "/assistente", "/ajustes"] }],
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
