import type { MetadataRoute } from "next";

/** Manifesto do app instalável (Android, iPhone e computador). Servido em /manifest.webmanifest. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/hoje",
    name: "PROJECT 2027",
    short_name: "Project 2027",
    description: "Rotina, preparação física, alimentação e evolução esportiva rumo a 2027.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/hoje",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["sports", "health", "fitness", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Hoje", url: "/hoje", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Treino", url: "/treino", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Assistente", url: "/assistente", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Recuperação", url: "/recuperacao", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
