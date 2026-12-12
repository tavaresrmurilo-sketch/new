/**
 * Marca do PROJECT 2027: um coração em duas fitas — esmeralda e turquesa — cujo traço direito
 * se abre e sobe. Saúde (coração), movimento (fitas) e evolução (o traço que sobe), num quadro
 * de 64×64. Fonte única para o ícone do app (scripts/generate-icons.ts), o logotipo e a página
 * offline.
 */

export const BRAND = {
  bgFrom: "#0d1a1c",
  bgTo: "#040809",
  emerald: "#10b981",
  emeraldDeep: "#059d6b",
  emeraldLight: "#2bd49b",
  teal: "#11b3a3",
  turquoise: "#45e3f7",
} as const;

/** Lado esquerdo do coração (fita esmeralda). */
export const MARK_LEFT = "M30.5 49 C 18.5 41, 11 33.5, 11 25 C 11 18.8, 15.5 14.5, 21 14.5 C 25.5 14.5, 29 17.5, 30.5 22";
/** Lóbulo direito, interrompido (fita turquesa). */
export const MARK_LOBE = "M30.5 22 C 32 17.5, 35.5 14.5, 40 14.5 C 42.1 14.5, 43.9 15.1, 45.4 16.2";
/** Traço que sai da ponta do coração e sobe (fita turquesa). */
export const MARK_RISE = "M30.5 49 C 39 43.5, 45 37.5, 48.3 30.5 L 53.5 15.5";

export const MARK_STROKE = 7;

/** SVG interno da marca (sem fundo), com gradientes e brilho opcionais. `id` evita colisão de ids. */
export function markSvg(opts: { id?: string; glow?: boolean; stroke?: number; mono?: string } = {}): string {
  const id = opts.id ?? "p27";
  const w = opts.stroke ?? MARK_STROKE;
  if (opts.mono) {
    return [MARK_LEFT, MARK_LOBE, MARK_RISE]
      .map((d) => `<path d="${d}" fill="none" stroke="${opts.mono}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`)
      .join("");
  }
  const defs = `<defs>
    <linearGradient id="${id}-em" x1="0.2" y1="1" x2="0.5" y2="0"><stop offset="0" stop-color="${BRAND.emeraldDeep}"/><stop offset="1" stop-color="${BRAND.emeraldLight}"/></linearGradient>
    <linearGradient id="${id}-tq" x1="0.5" y1="1" x2="0.9" y2="0"><stop offset="0" stop-color="${BRAND.teal}"/><stop offset="1" stop-color="${BRAND.turquoise}"/></linearGradient>
    <filter id="${id}-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter>
  </defs>`;
  const stroke = (d: string, grad: string, extra = "") =>
    `<path d="${d}" fill="none" stroke="url(#${id}-${grad})" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const glow = opts.glow
    ? stroke(MARK_LEFT, "em", ` filter="url(#${id}-glow)" opacity="0.45"`) + stroke(MARK_RISE, "tq", ` filter="url(#${id}-glow)" opacity="0.5"`)
    : "";
  return `${defs}${glow}${stroke(MARK_LEFT, "em")}${stroke(MARK_LOBE, "tq")}${stroke(MARK_RISE, "tq")}`;
}

/** Fundo escuro com brilhos suaves de esmeralda (baixo) e turquesa (alto). */
export function backgroundSvg(opts: { id?: string; radius?: number; border?: boolean } = {}): string {
  const id = opts.id ?? "p27";
  const rx = opts.radius ?? 0;
  return `<defs>
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${BRAND.bgFrom}"/><stop offset="1" stop-color="${BRAND.bgTo}"/></linearGradient>
    <radialGradient id="${id}-ga" cx="0.28" cy="0.78" r="0.6"><stop offset="0" stop-color="${BRAND.emerald}" stop-opacity="0.22"/><stop offset="1" stop-color="${BRAND.emerald}" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-gb" cx="0.8" cy="0.18" r="0.55"><stop offset="0" stop-color="#22d3ee" stop-opacity="0.18"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="64" height="64" rx="${rx}" fill="url(#${id}-bg)"/>
  <rect width="64" height="64" rx="${rx}" fill="url(#${id}-ga)"/>
  <rect width="64" height="64" rx="${rx}" fill="url(#${id}-gb)"/>${
    opts.border ? `<rect x="0.5" y="0.5" width="63" height="63" rx="${Math.max(0, rx - 0.5)}" fill="none" stroke="rgba(255,255,255,0.09)"/>` : ""
  }`;
}

/** Ícone completo em SVG (64×64). `scale` reduz a marca para caber na área segura. */
export function iconSvg(opts: { radius?: number; border?: boolean; scale?: number; glow?: boolean; stroke?: number; id?: string } = {}): string {
  const scale = opts.scale ?? 1;
  const offset = (64 - 64 * scale) / 2;
  const mark = markSvg({ id: opts.id, glow: opts.glow ?? true, stroke: opts.stroke });
  const inner = scale === 1 ? mark : `<g transform="translate(${offset} ${offset}) scale(${scale})">${mark}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${backgroundSvg({ id: opts.id, radius: opts.radius, border: opts.border })}${inner}</svg>`;
}
