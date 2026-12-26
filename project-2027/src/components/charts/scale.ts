/**
 * Contas dos gráficos (módulo puro): marcas do eixo, posição dos pontos no tempo, rótulos que cabem
 * e a curva. Sem medir a tela: o gráfico sai pronto do servidor e se ajusta a qualquer largura.
 */
import { diffDays, isValidDate } from "@/lib/dates";

export type Axis = { min: number; max: number; ticks: number[] };

const round = (v: number) => Math.round(v * 1e6) / 1e6;

/** Passo "redondo" (1, 2, 2,5 ou 5 vezes uma potência de dez) para pelo menos `raw`. */
function niceStep(raw: number, integer: boolean): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  for (const scale of [power, power * 10]) {
    for (const s of [1, 2, 2.5, 5]) {
      const step = round(s * scale);
      if (step >= raw - 1e-9 && (!integer || (Number.isInteger(step) && step >= 1))) return step;
    }
  }
  return integer ? 1 : raw;
}

/**
 * Eixo com marcas redondas que cobre os valores. `from` e `to` fixam as pontas (barras começam em 0);
 * sem elas, o eixo começa e termina na marca mais próxima.
 */
export function axisOf(values: number[], { from, to, integer = false, count = 4 }: { from?: number; to?: number; integer?: boolean; count?: number } = {}): Axis {
  let lo = from ?? (values.length ? Math.min(...values) : 0);
  let hi = to ?? (values.length ? Math.max(...values) : lo + count);
  if (hi <= lo) {
    // Um valor só (ou tudo igual): folga em volta, sem inventar variação.
    const room = Math.max(integer ? 1 : 0.5, Math.abs(lo) * 0.1);
    if (to === undefined) hi = lo + room;
    if (from === undefined) lo = Math.max(0, lo - room);
    if (hi <= lo) hi = lo + 1;
  }
  const step = niceStep((hi - lo) / count, integer);
  const min = from ?? round(Math.floor(lo / step + 1e-9) * step);
  const max = to ?? round(min + Math.ceil((hi - min) / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let i = 0; round(min + i * step) <= max + 1e-9; i++) ticks.push(round(min + i * step));
  return { min, max, ticks };
}

/** Distância (0 a 1) do topo do gráfico até o valor. */
export function depthOf(axis: Axis, value: number): number {
  return 1 - (Math.min(axis.max, Math.max(axis.min, value)) - axis.min) / (axis.max - axis.min);
}

/**
 * Posição de cada ponto na largura (0 a 1). Datas em ordem ficam na proporção dos dias (um mês sem
 * treinar aparece como um mês); outros rótulos, em distâncias iguais.
 */
export function positionsOf(labels: string[]): number[] {
  const last = labels.length - 1;
  if (last <= 0) return labels.map(() => 0.5);
  const even = labels.map((_, i) => i / last);
  if (!labels.every(isValidDate)) return even;
  const days = labels.map((d) => diffDays(labels[0]!, d));
  if (days.some((d, i) => i > 0 && d <= days[i - 1]!)) return even;
  return days.map((d) => d / days[last]!);
}

/** Centro de cada barra na largura (0 a 1). */
export const slotsOf = (count: number): number[] => Array.from({ length: count }, (_, i) => (i + 0.5) / count);

export type LabelRoom = "sempre" | "largo" | "nunca";

/**
 * Quais rótulos do eixo aparecem sem encostar uns nos outros, num celular estreito ("sempre") e num
 * gráfico mais largo ("largo" acrescenta os que cabem). O mais recente aparece sempre.
 */
export function labelsThatFit(positions: number[], labels: string[], { narrow = 200, wide = 390, letter = 6 }: { narrow?: number; wide?: number; letter?: number } = {}): LabelRoom[] {
  // Rótulos de duas palavras ("12 out") pedem mais distância que os de uma ("Qua") para não virarem uma frase só.
  const gap = labels.some((l) => l.includes(" ")) ? 11 : 6;
  const room: LabelRoom[] = labels.map(() => "nunca");
  const spanIn = (i: number, width: number): [number, number] => {
    const own = labels[i]!.length * letter;
    const start = Math.min(width - own, Math.max(0, positions[i]! * width - own / 2));
    return [start, start + own];
  };
  const fill = (width: number, as: LabelRoom) => {
    for (let i = labels.length - 1; i >= 0; i--) {
      if (room[i] !== "nunca") continue;
      const [from, to] = spanIn(i, width);
      const free = labels.every((_, j) => {
        if (room[j] === "nunca") return true;
        const [a, b] = spanIn(j, width);
        return to + gap <= a || from >= b + gap;
      });
      if (free) room[i] = as;
    }
  };
  fill(narrow, "sempre");
  fill(wide, "largo");
  return room;
}

export type Point = { x: number; y: number };

const n2 = (v: number) => Math.round(v * 100) / 100;

/** Curva suave que passa pelos pontos sem criar picos que não existem (monotônica em x). */
export function smoothPath(points: Point[]): string {
  if (points.length === 0) return "";
  const first = points[0]!;
  let path = `M${n2(first.x)} ${n2(first.y)}`;
  if (points.length === 1) return path;
  const slope = (a: Point, b: Point) => (b.y - a.y) / (b.x - a.x || 1e-6);
  const inner = (i: number) => {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const [s0, s1] = [slope(a, b), slope(b, c)];
    const mean = (s0 * (c.x - b.x) + s1 * (b.x - a.x)) / (c.x - a.x || 1e-6);
    return (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(mean)) || 0;
  };
  const end = points.length - 1;
  const tangent = points.map((_, i) => (i > 0 && i < end ? inner(i) : 0));
  if (end === 1) tangent[0] = tangent[1] = slope(points[0]!, points[1]!);
  else {
    tangent[0] = (3 * slope(points[0]!, points[1]!) - tangent[1]!) / 2;
    tangent[end] = (3 * slope(points[end - 1]!, points[end]!) - tangent[end - 1]!) / 2;
  }
  for (let i = 1; i <= end; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const third = (b.x - a.x) / 3;
    path += `C${n2(a.x + third)} ${n2(a.y + third * tangent[i - 1]!)} ${n2(b.x - third)} ${n2(b.y - third * tangent[i]!)} ${n2(b.x)} ${n2(b.y)}`;
  }
  return path;
}
