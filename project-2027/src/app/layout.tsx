import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { preload } from "react-dom";
import { Toaster } from "sonner";
import { appUrl } from "@/lib/env";
import { noteDocument } from "@/lib/meter";
import { splashLinks } from "@/lib/splash";
import { THEME_COLOR } from "@/lib/theme";
import { currentTheme } from "@/lib/theme-cookie";
import { MotionProvider } from "@/components/motion-provider";
import { OfflineBanner } from "@/components/shell/offline-banner";
import { ResumedSuccess } from "@/components/shell/resumed-success";
import { StartAtTop } from "@/components/shell/start-at-top";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { APP_NAME } from "@/lib/brand";
import "./globals.css";

const metadata: Metadata = {
  metadataBase: new URL(appUrl() ?? "http://localhost:3000"),
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Plataforma de saúde, alimentação, atividade física e hábitos saudáveis: planejamento de refeições, treinos para todos os níveis, lembretes inteligentes e acompanhamento da sua evolução.",
  applicationName: APP_NAME,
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

/** No iPhone, a barra do relógio acompanha a aparência: texto escuro sobre branco ou claro sobre o azul-noite. */
export async function generateMetadata(): Promise<Metadata> {
  const theme = await currentTheme();
  return { ...metadata, appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: theme === "escuro" ? "black-translucent" : "default" } };
}

/** Cor da barra do navegador conforme a aparência escolhida (Ajustes › Aparência). */
export async function generateViewport(): Promise<Viewport> {
  const theme = await currentTheme();
  return {
    themeColor:
      theme === "auto"
        ? [
            { media: "(prefers-color-scheme: light)", color: THEME_COLOR.claro },
            { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.escuro },
          ]
        : THEME_COLOR[theme],
    colorScheme: theme === "auto" ? "light dark" : theme === "claro" ? "light" : "dark",
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    // Android: o teclado virtual encolhe a área visível (as folhas e campos ficam acima dele).
    interactiveWidget: "resizes-content",
  };
}

/**
 * Depois de mostrar o alto da página, o React segura o conteúdo por até 300 ms, para juntar revelações próximas.
 * Aqui quase sempre há uma só, e essa espera era boa parte da abertura do app. O intervalo é medido por `$RT`, o
 * horário da última revelação: sem esse valor, cada parte aparece no quadro seguinte. Se um React novo deixar de
 * usar `$RT`, esta linha não faz nada, e o teste "abertura" avisa.
 */
const SHOW_CONTENT_AT_ONCE = `Object.defineProperty(window,"$RT",{configurable:true,get:function(){},set:function(){}});`;

/** O app abriu pela estrutura guardada no aparelho (scripts/gerar-abertura.tsx): o eletrocardiograma continua de onde estava. */
const CONTINUE_ECG = `try{var a=sessionStorage.getItem("p27-abertura");if(a){sessionStorage.removeItem("p27-abertura");document.documentElement.style.setProperty("--ecg-shift",Math.max(parseInt(a,10)-Date.now(),-1750)+"ms")}}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [theme, request] = await Promise.all([currentTheme(), headers()]);
  // Uma troca de tela que peça a página inteira também passa por aqui; só o documento passa pelo middleware.
  if (request.get("accept")?.includes("text/html")) noteDocument();
  const agent = request.get("user-agent") ?? "";
  // O Android não tem a Times New Roman: busca logo a equivalente, para o texto não trocar de letra na tela.
  if (/Android/i.test(agent)) {
    for (const weight of [400, 700]) preload(`/fonts/tinos-5.3.1-${weight}.woff2`, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }
  return (
    <html lang="pt-BR" data-theme={theme} suppressHydrationWarning>
      <head>
        <script nonce={request.get("x-nonce") ?? undefined} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SHOW_CONTENT_AT_ONCE + CONTINUE_ECG }} />
        {/iPhone|iPod/.test(agent) && (
          <>
            {/* O Next só gera a marcação sem "apple-"; sem esta, há iPhones que ignoram as imagens de abertura. */}
            <meta name="apple-mobile-web-app-capable" content="yes" />
            {splashLinks(theme).map((link) => (
              <link key={link.href} rel="apple-touch-startup-image" {...link} />
            ))}
          </>
        )}
      </head>
      <body>
        <div className="status-band" aria-hidden />
        <StartAtTop />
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
              toast: "!bg-surface !border !border-line-strong !text-fg !rounded-2xl !font-sans !shadow-float",
              description: "!text-muted",
            },
          }}
        />
        <ResumedSuccess />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
