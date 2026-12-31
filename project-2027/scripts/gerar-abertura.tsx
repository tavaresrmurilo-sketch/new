/**
 * Gera a estrutura de abertura do app em public/abertura/: a moldura (marca, barras e o esqueleto de cada tela), sem
 * nenhum dado da pessoa. O aparelho guarda estes arquivos (src/lib/client/opening.ts) e o service worker os mostra
 * no instante em que o app é aberto, enquanto o servidor responde.
 *
 * São os mesmos componentes e a mesma folha de estilo do app. Roda antes de cada build (npm run build), por isso os
 * arquivos não ficam no repositório e nunca envelhecem.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import tailwind from "@tailwindcss/postcss";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import postcss from "postcss";
import { renderToStaticMarkup } from "react-dom/server";
import { BottomNav } from "../src/components/shell/bottom-nav";
import { AppFrame } from "../src/components/shell/frame";
import { NAV_ITEMS } from "../src/components/shell/nav-items";
import { RouteSkeleton } from "../src/components/shell/route-skeleton";
import { Sidebar } from "../src/components/shell/sidebar";
import { APP_NAME } from "../src/lib/brand";
import { themeTags } from "../src/lib/client/opening";

const root = path.join(import.meta.dirname, "..");
const out = path.join(root, "public", "abertura");

/** O que vem do banco nunca chega aqui: as barras ficam como no primeiro instante da tela de verdade. */
const never = new Promise<never>(() => undefined);
const nothing = async () => undefined;
/** As barras pedem o roteador do Next para reagir ao toque; numa página parada ele não é usado. */
const router = {} as AppRouterInstance;

/**
 * Pede ao service worker para avisar quando a resposta do servidor chegar e então recarrega: a página de verdade
 * entra com os cabeçalhos de segurança dela. O horário guardado deixa o eletrocardiograma continuar de onde estava.
 * Se a estrutura aparecer três vezes seguidas sem a página de verdade entrar, a cópia é apagada e o app abre direto.
 */
const SCRIPT = `(function(){
var l=location,n=Date.now(),v=1;
if(l.pathname.indexOf("/abertura/")===0){l.replace("/hoje");return}
try{var a=(sessionStorage.getItem("p27-abertura")||"").split(",");if(n-a[0]<6e4)v+=Number(a[1])||0;sessionStorage.setItem("p27-abertura",n+","+v)}catch(e){}
function abrir(){l.reload()}
if(v>2){caches.delete("p27-abertura").then(abrir,abrir);return}
fetch("/abertura/pronta?para="+encodeURIComponent(l.pathname+l.search),{cache:"no-store"}).then(abrir,abrir);
setTimeout(function(){document.documentElement.setAttribute("data-demora","")},6e3)
})()`.replace(/\n/g, "");

const sha256 = (text: string) => createHash("sha256").update(text).digest("base64");

function body(pathname: string): string {
  const html = renderToStaticMarkup(
    <AppRouterContext value={router}>
      <PathnameContext value={pathname}>
        <div className="status-band" aria-hidden />
        <AppFrame sidebar={<Sidebar name={never} logout={nothing} unread={never} />} bottom={<BottomNav logout={nothing} unread={never} />}>
          <RouteSkeleton />
        </AppFrame>
        {/* Aparece depois de alguns segundos: quem está esperando sabe que o app não travou. */}
        <div role="status" className="safe-top pointer-events-none fixed inset-x-0 top-0 z-[60] hidden justify-center [[data-demora]_&]:flex">
          <div className="mt-2 rounded-xl border border-warn-line bg-surface-2/95 px-4 py-2 text-xs font-medium text-warn">A conexão está lenta. Seus dados estão a caminho.</div>
        </div>
      </PathnameContext>
    </AppRouterContext>,
  );
  // Para o botão de sair, o React acrescenta um endereço e um script próprios; aqui não há o que enviar.
  return html.replace(/ action="javascript:[^"]*"/g, "").replace(/<script>.*?<\/script>/gs, "");
}

const unescape = (text: string) => text.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** A folha de estilo do app, só com as classes que a estrutura usa. */
async function styles(html: string): Promise<string> {
  const file = path.join(root, "src", "app", "globals.css");
  const classes = new Set([...html.matchAll(/ class="([^"]*)"/g)].flatMap((m) => unescape(m[1]).split(/\s+/)).filter(Boolean));
  const source = readFileSync(file, "utf8").replace('@import "tailwindcss";', `@import "tailwindcss" source(none);\n@source inline("${[...classes].join(" ")}");`);
  if (!source.includes("source(none)")) throw new Error("globals.css mudou: não encontrei a linha que importa o Tailwind.");
  return (await postcss([tailwind({ base: root, optimize: { minify: true } })]).process(source, { from: file })).css;
}

function page(pathname: string, css: string): string {
  const csp = [
    "default-src 'none'",
    `script-src 'sha256-${sha256(SCRIPT)}'`,
    `style-src 'sha256-${sha256(css)}'`,
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  return `<!doctype html><html lang="pt-BR" data-theme="claro"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">${themeTags("claro")}<meta name="robots" content="noindex"><title>${APP_NAME}</title><style>${css}</style></head><body data-abertura>${body(pathname)}<script>${SCRIPT}</script></body></html>`;
}

/** A página de cada tela do menu, pelo endereço dela. */
export async function openingPages(): Promise<Map<string, string>> {
  const screens = NAV_ITEMS.map((item) => item.href);
  const css = await styles(screens.map(body).join(""));
  return new Map(screens.map((href) => [href, page(href, css)]));
}

async function main() {
  const pages = await openingPages();
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const [href, html] of pages) writeFileSync(path.join(out, `${href.slice(1)}.html`), html);
  const largest = Math.max(...[...pages.values()].map((html) => html.length));
  console.log(`[abertura] ${pages.size} telas em public/abertura (até ${Math.round(largest / 1024)} KB cada)`);
}

// Os testes importam este arquivo só para conferir as páginas.
if (process.argv[1] === import.meta.filename) {
  void main().catch((err) => {
    console.error("[abertura]", err);
    process.exit(1);
  });
}
