import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/brand";

/** Manifesto do app instalável (Android, iPhone e computador). Servido em /manifest.webmanifest. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/hoje",
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Saúde, alimentação, treinos e hábitos saudáveis em um só lugar: planeje refeições, treine no seu nível, receba lembretes e acompanhe sua evolução.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/hoje",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["health", "fitness", "lifestyle", "food"],
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Atalhos ao tocar e segurar o ícone (Android). O próprio ícone já abre a tela Hoje.
    shortcuts: [
      { name: "Treino", short_name: "Treino", url: "/treino", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Registrar água", short_name: "Água", url: "/nutricao/agua", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Alimentação", short_name: "Alimentação", url: "/nutricao", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Assistente", short_name: "Assistente", url: "/assistente", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
