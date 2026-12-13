/**
 * Origem de quem chega ao app (página inicial ou cadastro): só uma CATEGORIA, como "google" ou
 * "whatsapp", nunca o endereço completo de onde a pessoa veio. Usada nas contagens anônimas da
 * página inicial e no cadastro (users.signup_source), para o painel mostrar de onde vêm as contas.
 */

export const SOURCE_COOKIE = "p27_origem";
/** Validade do cookie de origem: 30 dias (depois do cadastro, ele é apagado). */
export const SOURCE_COOKIE_MAX_AGE = 30 * 86_400;

export const SOURCE_LABELS: Record<string, string> = {
  direto: "Acesso direto",
  google: "Google",
  bing: "Bing",
  duckduckgo: "DuckDuckGo",
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  x: "X (Twitter)",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
  reddit: "Reddit",
  email: "E-mail",
  indicacao: "Indicação",
  link: "Link copiado da página inicial",
  compartilhar: "Compartilhado pelo celular",
  "outro-site": "Outro site",
};

/** Apelidos comuns em links de campanha (?utm_source=...). */
const ALIASES: Record<string, string> = {
  ig: "instagram",
  insta: "instagram",
  fb: "facebook",
  meta: "facebook",
  wa: "whatsapp",
  wpp: "whatsapp",
  zap: "whatsapp",
  whats: "whatsapp",
  tg: "telegram",
  twitter: "x",
  yt: "youtube",
  tt: "tiktok",
  newsletter: "email",
  "e-mail": "email",
  mail: "email",
  gmail: "email",
  convite: "indicacao",
  ref: "indicacao",
};

const SLUG = /^[a-z0-9][a-z0-9_-]{0,23}$/;

/**
 * Valor aceito como origem: uma categoria conhecida ou o nome curto de uma campanha
 * (letras minúsculas, números, "-" e "_", até 24 caracteres). Qualquer outra coisa vira null.
 */
export function normalizeSource(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "-");
  if (!v) return null;
  const known = ALIASES[v] ?? v;
  return SLUG.test(known) ? known : null;
}

/** Aplicativos Android que aparecem como "android-app://pacote" no referrer. */
const ANDROID_APPS: Array<[RegExp, string]> = [
  [/^com\.google\.android\.gm$/, "email"],
  [/^com\.google\.android\.googlequicksearchbox$/, "google"],
  [/^com\.instagram\.android$/, "instagram"],
  [/^com\.facebook\.(katana|lite|orca)$/, "facebook"],
  [/^com\.whatsapp(\.w4b)?$/, "whatsapp"],
  [/^org\.telegram\./, "telegram"],
  [/^com\.twitter\.android$/, "x"],
  [/^com\.zhiliaoapp\.musically$/, "tiktok"],
  [/^com\.google\.android\.youtube$/, "youtube"],
  [/^com\.linkedin\.android$/, "linkedin"],
];

/** Sites conhecidos pelo endereço (sem "www.", "m.", "l." ou "lm." no começo). */
const HOSTS: Array<[RegExp, string]> = [
  [/^(mail\.google\.com|outlook\.(live|office)\.com|mail\.yahoo\.com|webmail\.)/, "email"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)(t\.me|telegram\.org|telegram\.me)$/, "telegram"],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, "x"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/(^|\.)pinterest\.[a-z.]+$/, "pinterest"],
  [/(^|\.)reddit\.com$/, "reddit"],
];

/**
 * Categoria a partir do referrer (de onde a pessoa clicou). null quando a navegação é dentro do
 * próprio app (não muda a origem já registrada); "direto" quando não há referrer.
 */
export function sourceFromReferrer(referrer: string, ownHost: string): string | null {
  if (!referrer) return "direto";
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return "outro-site";
  }
  if (url.protocol === "android-app:") {
    const pkg = url.hostname.toLowerCase();
    return ANDROID_APPS.find(([re]) => re.test(pkg))?.[1] ?? "outro-site";
  }
  const host = url.hostname.toLowerCase();
  if (host === ownHost.toLowerCase().replace(/:\d+$/, "")) return null;
  const bare = host.replace(/^(www|m|l|lm|mobile)\./, "");
  return HOSTS.find(([re]) => re.test(bare))?.[1] ?? "outro-site";
}

/**
 * Origem desta visita: link de convite (?ref=) > campanha (?utm_source=) > referrer.
 * null = navegação interna (mantém a origem anterior).
 */
export function detectSource(url: URL, referrer: string): string | null {
  if (url.searchParams.get("ref")) return "indicacao";
  const utm = normalizeSource(url.searchParams.get("utm_source"));
  if (utm) return utm;
  return sourceFromReferrer(referrer, url.host);
}

/** Rótulo para o painel (campanhas sem rótulo aparecem pelo próprio nome). */
export function sourceLabel(source: string | null | undefined): string {
  if (!source) return "Sem origem registrada";
  return SOURCE_LABELS[source] ?? `Campanha: ${source}`;
}
