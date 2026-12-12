import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { OfflineBanner } from "@/components/shell/offline-banner";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { barlow, barlowCondensed } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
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

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${barlow.variable} ${barlowCondensed.variable}`}>
      <body>
        <OfflineBanner />
        {children}
        <Toaster
          theme="dark"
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
