import type { MetadataRoute } from "next";

/** Manifesto do app instalável (Android, iPhone e computador). Servido em /manifest.webmanifest. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/hoje",
    name: "PROJECT 2027",
    short_name: "Project 2027",
    description: "Saúde, alimentação, treinos e hábitos saudáveis em um só lugar: planeje refeições, treine no seu nível, receba lembretes e acompanhe sua evolução.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/hoje",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["health", "fitness", "lifestyle", "food"],
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Hoje", url: "/hoje", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Treino", url: "/treino", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Assistente", url: "/assistente", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Alimentação", url: "/nutricao", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
