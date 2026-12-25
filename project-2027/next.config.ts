import path from "node:path";
import type { NextConfig } from "next";

// Este app vive na pasta project-2027/ de um repositório que contém outros projetos
// (cada um com seu próprio package-lock.json). Fixamos a raiz para o Turbopack não subir até a pasta pai.
const projectRoot = path.resolve(__dirname);

// Cabeçalhos de segurança aplicados a todas as respostas. A Content-Security-Policy com nonce
// por requisição é aplicada em src/proxy.ts (precisa ser gerada a cada página).
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Câmera (código de barras) e microfone (registro de água por voz) só no próprio site, sempre com a permissão do navegador.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  turbopack: { root: projectRoot },
  outputFileTracingRoot: projectRoot,
  poweredByHeader: false,
  devIndicators: false,
  // Não gerar AGENTS.md automaticamente neste subprojeto.
  agentRules: false,
  serverExternalPackages: ["web-push"],
  // O app não usa next/image: sem isto, /_next/image ficaria aberto para qualquer pessoa gastar
  // processamento (e a cota da hospedagem) redimensionando as imagens do site.
  images: { unoptimized: true },
  experimental: {
    // Detecta quedas de conexão e reenvia navegações e Server Actions quando a rede volta
    // (útil na academia, onde o sinal costuma oscilar).
    useOffline: true,
    agentUpgrade: false,
    // Voltar a uma tela visitada há menos de 30 s é instantâneo (usa a cópia já carregada). Ações
    // que mudam dados revalidam as telas, então nada fica desatualizado depois de um registro.
    staleTimes: { dynamic: 30 },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      {
        // Reconhecimento de texto (OCR): arquivos versionados na pasta (v7), baixados só quando a pessoa
        // importa uma ficha por foto. Podem ficar no cache do aparelho por um ano.
        source: "/ocr/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // Fonte dos aparelhos sem a Times New Roman: a versão está no nome do arquivo.
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
