import { THEME_COLOR, type ThemeChoice } from "@/lib/theme";

/**
 * A estrutura de abertura: a moldura do app, sem nenhum dado da pessoa, guardada no aparelho. O service worker
 * (public/sw.js) a mostra no instante em que o app é aberto, enquanto o servidor responde; sem ela, o celular fica
 * com a tela vazia até a resposta chegar. Os arquivos são gerados a cada build por scripts/gerar-abertura.tsx.
 *
 * Só fica guardada com a conta conectada: a tela de entrada apaga (`forgetOpening`).
 */
export const OPENING_CACHE = "p27-abertura";
/** Qual versão e qual aparência estão guardadas. Mudou uma das duas, a cópia é refeita. */
const STATE = "/abertura/estado";

/** O arquivo da estrutura de uma tela. O service worker monta o mesmo endereço a partir do caminho aberto. */
export function openingFile(pathname: string): string {
  return `/abertura/${pathname.split("/")[1]}.html`;
}

/** As marcações da página que dependem da aparência. O arquivo é gerado com a clara. */
export function themeTags(theme: ThemeChoice): string {
  const color = (value: string, media?: string) => `<meta name="theme-color" content="${value}"${media ? ` media="${media}"` : ""}>`;
  if (theme !== "auto") return `${color(THEME_COLOR[theme])}<meta name="color-scheme" content="${theme === "escuro" ? "dark" : "light"}">`;
  return `${color(THEME_COLOR.claro, "(prefers-color-scheme: light)")}${color(THEME_COLOR.escuro, "(prefers-color-scheme: dark)")}<meta name="color-scheme" content="light dark">`;
}

/** Põe na estrutura a aparência que a pessoa escolheu. */
export function withTheme(html: string, theme: ThemeChoice): string {
  return html.replace('data-theme="claro"', `data-theme="${theme}"`).replace(themeTags("claro"), themeTags(theme));
}

/** Guarda a estrutura da tela atual, para a próxima vez que o app for aberto nela. */
export async function rememberOpening(pathname: string, theme: ThemeChoice, version: string): Promise<void> {
  const cache = await caches.open(OPENING_CACHE);
  const state = `${version} ${theme}`;
  if ((await (await cache.match(STATE))?.text()) !== state) {
    await Promise.all((await cache.keys()).map((kept) => cache.delete(kept)));
    await cache.put(STATE, new Response(state));
  }
  // A tela Hoje é a que o ícone do app abre: fica guardada desde a primeira vez, seja qual for a tela atual.
  for (const file of new Set([openingFile("/hoje"), openingFile(pathname)])) {
    if (await cache.match(file)) continue;
    const response = await fetch(file);
    if (!response.ok) continue;
    const headers = new Headers(response.headers);
    for (const name of ["content-encoding", "content-length", "etag"]) headers.delete(name);
    await cache.put(file, new Response(withTheme(await response.text(), theme), { headers }));
  }
}

export async function forgetOpening(): Promise<void> {
  await caches.delete(OPENING_CACHE);
}
