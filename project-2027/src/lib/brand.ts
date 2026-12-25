/**
 * Marca do PROJECT 2027: um coração azul atravessado por um pulso verde, o traço de um
 * eletrocardiograma. O mesmo desenho em dourado é o símbolo dos pontos. Quadro de 64×64.
 *
 * Fonte única para o ícone do app (scripts/generate-icons.ts), o logotipo, o eletrocardiograma do
 * alto das telas, a página offline e o PDF. As cores das telas ficam em globals.css.
 */

export const BRAND = {
  blueLight: "#3b8bff",
  blue: "#1163e0",
  blueDeep: "#0a3fa3",
  green: "#16a34a",
  greenDeep: "#0a7238",
  goldLight: "#ffdf86",
  gold: "#e0a526",
  goldDeep: "#a86a06",
  goldInk: "#7d5200",
  white: "#ffffff",
} as const;

/** O coração, cheio. */
export const MARK_HEART =
  "M32 56.5 C 13.5 43.5, 5 33, 5 21.8 C 5 13.2, 11.6 7, 19.4 7 C 24.8 7, 29.4 9.8, 32 14.2 C 34.6 9.8, 39.2 7, 44.6 7 C 52.4 7, 59 13.2, 59 21.8 C 59 33, 50.5 43.5, 32 56.5 Z";
/** O pulso, que atravessa o coração de lado a lado. */
export const MARK_PULSE = "M2.5 31 H17.5 L22 23.5 L28.5 42 L36 15.5 L41.6 35.5 L45 31 H61.5";

/** Espessura do pulso e do contorno que o separa do coração. */
export const MARK_STROKE = 4.2;
export const MARK_HALO = 8.4;

export type MarkTone = "cor" | "ouro";

/** Cores do coração (claro, médio, escuro) e do pulso em cada versão da marca. */
export const MARK_COLORS: Record<MarkTone, { heart: readonly [string, string, string]; pulse: string }> = {
  cor: { heart: [BRAND.blueLight, BRAND.blue, BRAND.blueDeep], pulse: BRAND.green },
  ouro: { heart: [BRAND.goldLight, BRAND.gold, BRAND.goldDeep], pulse: BRAND.goldInk },
};

const line = (d: string, color: string, width: number) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** SVG interno da marca (sem fundo). `id` evita que duas marcas na mesma página disputem o gradiente. */
export function markSvg(opts: { id?: string; tone?: MarkTone; stroke?: number; halo?: string; mono?: string } = {}): string {
  const id = opts.id ?? "p27";
  const width = opts.stroke ?? MARK_STROKE;
  const gap = width + (MARK_HALO - MARK_STROKE);
  if (opts.mono) {
    // Uma cor só (selo da barra de status do Android): o pulso é o vazio dentro do coração.
    return `<defs><mask id="${id}-corte"><rect width="64" height="64" fill="#fff"/>${line(MARK_PULSE, "#000", width + 1.6)}</mask></defs><path d="${MARK_HEART}" fill="${opts.mono}" mask="url(#${id}-corte)"/>`;
  }
  const { heart, pulse } = MARK_COLORS[opts.tone ?? "cor"];
  return `<defs><linearGradient id="${id}-coracao" x1="0.15" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="${heart[0]}"/><stop offset="0.5" stop-color="${heart[1]}"/><stop offset="1" stop-color="${heart[2]}"/></linearGradient></defs><path d="${MARK_HEART}" fill="url(#${id}-coracao)"/>${line(MARK_PULSE, opts.halo ?? BRAND.white, gap)}${line(MARK_PULSE, pulse, width)}`;
}

/** Ícone completo em SVG (64×64), sobre fundo branco. `scale` reduz a marca para caber na área segura. */
export function iconSvg(opts: { radius?: number; border?: boolean; scale?: number; stroke?: number; id?: string } = {}): string {
  const scale = opts.scale ?? 1;
  const rx = opts.radius ?? 0;
  // O coração é mais alto no quadro do que no peso: desce um pouco para ficar no centro.
  const x = (64 - 64 * scale) / 2;
  const y = x + 0.6 * scale;
  const mark = markSvg({ id: opts.id, stroke: opts.stroke });
  const border = opts.border ? `<rect x="0.5" y="0.5" width="63" height="63" rx="${Math.max(0, rx - 0.5)}" fill="none" stroke="#d3e1f3"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${rx}" fill="${BRAND.white}"/>${border}<g transform="translate(${x} ${y}) scale(${scale})">${mark}</g></svg>`;
}

/* ------------------------------ Eletrocardiograma ------------------------------ */

/** Largura de um batimento do traço, no tamanho original. */
export const BEAT_WIDTH = 44;

/**
 * Traço de eletrocardiograma: linha de base, onda P, pico e onda T, repetidos. `height` é a altura do
 * pico e `lead` é o trecho reto antes do primeiro batimento (desencontra um traço do outro).
 */
export function ecgPath({ y, beats, height = 18, lead = 0, tail = 0 }: { y: number; beats: number; height?: number; lead?: number; tail?: number }): string {
  const k = height / 16;
  const n = (v: number) => Number((v * k).toFixed(2));
  const beat = `h6 q3 ${n(-4)} 6 0 h3 l2 ${n(2.5)} l3.2 ${n(-18.5)} l3.8 ${n(25)} l2.5 ${n(-9)} h3.5 q4.5 ${n(-6.5)} 9 0 h5`;
  return `M0 ${y}${lead > 0 ? ` h${lead}` : ""} ${Array.from({ length: beats }, () => beat).join(" ")}${tail > 0 ? ` h${tail}` : ""}`;
}

/** Os dois traços (azul em cima, verde embaixo) no quadro usado nas telas e no PDF. */
export const ECG_BOX = { width: 132, height: 46 } as const;
export const ECG_BLUE = ecgPath({ y: 17, beats: 3, height: 13 });
export const ECG_GREEN = ecgPath({ y: 36, beats: 2, height: 11, lead: 22, tail: 22 });
