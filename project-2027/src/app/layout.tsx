import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Toaster } from "sonner";
import { appUrl } from "@/lib/env";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { MotionProvider } from "@/components/motion-provider";
import { OfflineBanner } from "@/components/shell/offline-banner";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { barlow, barlowCondensed } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl() ?? "http://localhost:3000"),
  title: { default: "PROJECT 2027", template: "%s · PROJECT 2027" },
  description: "Plataforma de saúde, alimentação, atividade física e hábitos saudáveis: planejamento de refeições, treinos para todos os níveis, lembretes inteligentes e acompanhamento da sua evolução.",
  applicationName: "PROJECT 2027",
  appleWebApp: { capable: true, title: "PROJECT 2027", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

const DARK = "#000000";
const LIGHT = "#f4f6f8";

/** Cor da barra do navegador conforme a aparência escolhida (Ajustes › Aparência). */
export async function generateViewport(): Promise<Viewport> {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return {
    themeColor:
      theme === "auto"
        ? [
            { media: "(prefers-color-scheme: light)", color: LIGHT },
            { media: "(prefers-color-scheme: dark)", color: DARK },
          ]
        : theme === "claro"
          ? LIGHT
          : DARK,
    colorScheme: theme === "auto" ? "light dark" : theme === "claro" ? "light" : "dark",
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    // Android: o teclado virtual encolhe a área visível (as folhas e campos ficam acima dele).
    interactiveWidget: "resizes-content",
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="pt-BR" data-theme={theme} className={`${barlow.variable} ${barlowCondensed.variable}`}>
      <body>
        <MotionProvider>
          <OfflineBanner />
          {children}
        </MotionProvider>
        <Toaster
          theme={theme === "auto" ? "system" : theme === "claro" ? "light" : "dark"}
          position="top-center"
          offset={16}
          toastOptions={{
            classNames: {
              toast: "!bg-surface-2 !border !border-line-strong !text-fg !rounded-2xl !font-sans",
              description: "!text-muted",
            },
          }}
        />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
