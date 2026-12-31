/**
 * O nome do app, em um lugar só: telas, e-mails, notificações, documentos, manifesto e ícones leem daqui. Os
 * arquivos que não passam pela compilação (public/sw.js e public/offline.html) repetem o nome; tests/unit/brand
 * avisa se um deles ficar diferente.
 */
export const APP_NAME = "NEXVITA";

/** O nome na logomarca: a primeira parte na cor do texto, a segunda em verde. */
export const WORDMARK = ["NEX", "VITA"] as const;

/** O nome usado até a versão 1.2. */
export const FORMER_NAME = "PROJECT 2027";

/** Enquanto a mudança é recente, o app lembra o nome anterior. Para encerrar essa fase, troque por `false`. */
export const SHOW_FORMER_NAME: boolean = true;

/** "NEXVITA — anteriormente PROJECT 2027" durante a transição; depois, só o nome. */
export const APP_NAME_IN_TRANSITION = SHOW_FORMER_NAME ? `${APP_NAME} — anteriormente ${FORMER_NAME}` : APP_NAME;

/** Começo do nome dos arquivos que o app entrega ("nexvita-dados-…"). Os guardados até a 1.2 começam com o anterior. */
export const FILE_PREFIX = "nexvita";
export const FORMER_FILE_PREFIX = "project-2027";

/**
 * A marca: um coração azul em contorno e, dentro dele, um pulso verde de eletrocardiograma que desenha o "N" do nome.
 * O mesmo desenho em dourado é o símbolo dos pontos. Quadro de 64×64.
 *
 * Fonte única para o ícone do app (scripts/generate-icons.ts), a abertura do iPhone (scripts/generate-splash.ts), o
 * logotipo, o eletrocardiograma do alto das telas, a página offline e o PDF. As cores das telas (e as do tema escuro)
 * ficam em globals.css.
 */

export const BRAND = {
  /** O coração e o traço de cima do eletrocardiograma. */
  blue: "#0202fd",
  /** O pulso dentro do coração. */
  pulse: "#04b003",
  /** O traço de baixo do eletrocardiograma e a segunda parte do nome. */
  green: "#049903",
  /** Os textos. */
  navy: "#020245",
  /** O símbolo dos pontos. */
  gold: "#d59f0f",
  /** Contorno dos cartões. */
  line: "#93c5fd",
  white: "#ffffff",
} as const;

/** O contorno do coração e, dentro dele, o pulso de um lado ao outro: desce, sobe, cruza e sobe, como um "N". */
export const MARK_HEART =
  "M32 9.68C29.38 6.71 25.28 5.15 21.03 5.15C11.13 5.15 3.59 13.07 3.59 22.98C3.59 36.56 16.01 46.75 32 58C47.99 46.75 60.41 36.56 60.41 22.98C60.41 13.07 52.87 5.15 42.97 5.15C38.72 5.15 34.62 6.71 32 9.68Z";
export const MARK_PULSE = "M4.83 31.04H17.4L23.2 41.8V17.4L40.8 41.8V17.4L46.6 31.04H59.31";

/** Espessura do contorno; o pulso é um pouco mais fino. Em tamanhos pequenos a marca pede traço mais grosso. */
export const MARK_STROKE = 3.2;
export const MARK_STROKE_SMALL = 4.4;
export const pulseStroke = (stroke: number) => Number((stroke * 0.91).toFixed(2));

export type MarkTone = "cor" | "ouro";

/** Cores do coração e do pulso em cada versão da marca. */
export const MARK_COLORS: Record<MarkTone, { heart: string; pulse: string }> = {
  cor: { heart: BRAND.blue, pulse: BRAND.pulse },
  ouro: { heart: BRAND.gold, pulse: BRAND.gold },
};

/** SVG interno da marca (sem fundo). `mono` pinta tudo de uma cor só (selo da barra de status do Android). */
export function markSvg(opts: { tone?: MarkTone; stroke?: number; mono?: string } = {}): string {
  const stroke = opts.stroke ?? MARK_STROKE;
  const { heart, pulse } = opts.mono ? { heart: opts.mono, pulse: opts.mono } : MARK_COLORS[opts.tone ?? "cor"];
  // O pulso vai por baixo: o contorno do coração passa por cima das pontas dele.
  return `<path d="${MARK_PULSE}" fill="none" stroke="${pulse}" stroke-width="${pulseStroke(stroke)}" stroke-linejoin="round"/><path d="${MARK_HEART}" fill="none" stroke="${heart}" stroke-width="${stroke}"/>`;
}

/** Ícone completo em SVG (64×64), sobre fundo branco. `scale` reduz a marca para caber na área segura. */
export function iconSvg(opts: { radius?: number; border?: boolean; scale?: number; stroke?: number } = {}): string {
  const scale = opts.scale ?? 1;
  const rx = opts.radius ?? 0;
  // O coração tem mais peso no alto do que na ponta: desce um pouco para parecer no centro.
  const x = Number(((64 - 64 * scale) / 2).toFixed(3));
  const y = Number((x + 0.9 * scale).toFixed(3));
  const border = opts.border ? `<rect x="0.5" y="0.5" width="63" height="63" rx="${Math.max(0, rx - 0.5)}" fill="none" stroke="#aed4fd"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${rx}" fill="${BRAND.white}"/>${border}<g transform="translate(${x} ${y}) scale(${scale})">${markSvg({ stroke: opts.stroke })}</g></svg>`;
}

/* ------------------------------ Eletrocardiograma ------------------------------ */

/**
 * O eletrocardiograma duplo do alto das telas: dois traços que correm juntos, o azul em cima e o verde
 * logo abaixo, com três batimentos. Quadro usado nas telas e no PDF.
 */
export const ECG_BOX = { width: 408, height: 54 } as const;
export const ECG_STROKE = 3.2;

/** Onde fica o pico de cada batimento. */
const BEATS = [66.2, 197.6, 325] as const;

type Beat = ReadonlyArray<readonly [dx: number, y: number]>;

/** Linha de base em `y`, com o desenho do batimento repetido em cada pico. */
export function ecgPath(y: number, beat: Beat): string {
  const n = (v: number) => Number(v.toFixed(2));
  const [start, ...rest] = beat;
  const beats = BEATS.map((x) => `H${n(x + start![0])}${rest.map(([dx, py]) => `L${n(x + dx)} ${py}`).join("")}`);
  return `M0 ${y}${beats.join("")}H${ECG_BOX.width}`;
}

export const ECG_BLUE = ecgPath(26.05, [
  [-9.5, 26.05],
  [0, 4.65],
  [13.1, 37.2],
  [19.8, 26.05],
]);
export const ECG_GREEN = ecgPath(34, [
  [-6.3, 34],
  [-0.1, 19.9],
  [12, 51.3],
  [21.1, 34],
]);
