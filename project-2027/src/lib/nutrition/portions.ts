/**
 * Ajuste automático de porções (módulo puro): multiplica as quantidades das receitas
 * ("1/2 xícara", "2 colheres de sopa", "1 xícara e meia", "300 g", "1 a 2 unidades") e mantém
 * como estão as medidas sem número exato ("a gosto", "1 pitada", "1 fio").
 */

const VAGUE = /^(a gosto|algumas gotas|1 (fio|pitada|punhado))\b/i;

/** Singular e plural das medidas caseiras mais comuns nas receitas. */
const UNIT_FORMS: Array<[string, string]> = [
  ["unidade", "unidades"],
  ["xícara", "xícaras"],
  ["colher", "colheres"],
  ["dente", "dentes"],
  ["fatia", "fatias"],
  ["lata", "latas"],
  ["pote", "potes"],
  ["filé", "filés"],
  ["concha", "conchas"],
  ["folha", "folhas"],
  ["copo", "copos"],
  ["prato", "pratos"],
  ["rodela", "rodelas"],
  ["pequeno", "pequenos"],
  ["pequena", "pequenas"],
  ["médio", "médios"],
  ["média", "médias"],
  ["grande", "grandes"],
  ["maço", "maços"],
  ["ramo", "ramos"],
  ["talo", "talos"],
  ["posta", "postas"],
  ["sachê", "sachês"],
  ["pacote", "pacotes"],
  ["caixa", "caixas"],
  ["caixinha", "caixinhas"],
  ["pedaço", "pedaços"],
  ["vidro", "vidros"],
  ["fino", "finos"],
  ["fina", "finas"],
];
const SINGULAR = new Map(UNIT_FORMS.map(([s, p]) => [p, s]));
const PLURAL = new Map(UNIT_FORMS);
const METRIC = /^(g|kg|ml|l|mg)\b/i;

const FRACTIONS: Array<[number, string]> = [
  [0.25, "1/4"],
  [1 / 3, "1/3"],
  [0.5, "1/2"],
  [2 / 3, "2/3"],
  [0.75, "3/4"],
];

/** Número de medida caseira: inteiro, fração comum ou "inteiro e fração" (ex.: "1 e 1/2"). */
export function formatHousehold(value: number): string {
  if (value <= 0) return "0";
  let whole = Math.floor(value + 1e-9);
  let rest = value - whole;
  let frac = "";
  if (rest > 0.12) {
    const [best] = [...FRACTIONS, [1, ""] as [number, string]].sort((a, b) => Math.abs(a[0] - rest) - Math.abs(b[0] - rest));
    if (best![0] === 1) {
      whole += 1;
      rest = 0;
    } else frac = best![1];
  }
  if (whole === 0) return frac || "1/4";
  return frac ? `${whole} e ${frac}` : String(whole);
}

function formatMetric(value: number, unit: string): string {
  const u = unit.toLowerCase();
  // 1.000 g ou mais vira kg; 1.000 ml ou mais vira L.
  if ((u === "g" || u === "ml") && value >= 1000) return `${(Math.round(value / 100) / 10).toLocaleString("pt-BR")} ${u === "g" ? "kg" : "L"}`;
  const rounded = value >= 50 ? Math.round(value / 5) * 5 : value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded.toLocaleString("pt-BR")} ${unit}`;
}

function parseNumber(token: string): number | null {
  const mixed = /^(\d+)\s+e\s+(\d+)\/(\d+)$/.exec(token);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = /^(\d+)\/(\d+)$/.exec(token);
  if (frac) return Number(frac[2]) === 0 ? null : Number(frac[1]) / Number(frac[2]);
  const n = Number(token.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function adjustUnit(unit: string, value: number): string {
  const lower = unit.toLowerCase();
  if (value >= 2 && PLURAL.has(lower)) return PLURAL.get(lower)!;
  if (value < 2 && SINGULAR.has(lower)) return SINGULAR.get(lower)!;
  return unit;
}

/**
 * Quantidade da receita para `factor` vezes as porções originais. Cada número seguido de uma
 * medida é ajustado (inclusive dentro de parênteses, como "1 pote (170 g)").
 */
export function scaleQuantity(quantity: string, factor: number): string {
  if (!quantity || factor === 1 || !(factor > 0)) return quantity;
  if (VAGUE.test(quantity.trim())) return quantity;
  // "de" só como palavra solta ("1/3 de xícara"), nunca o começo de "dentes". Depois da medida,
  // um adjetivo opcional ("fatia grande", "rodela fina") acompanha o singular/plural.
  const re = /(\d+\s+e\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)(\s+de(?=\s))?(?:\s+([a-zà-ú]+))?(?:\s+(?!e\s)(?!ou\s)([a-zà-ú]+))?(\s+e\s+meia)?/gi;
  return quantity.replace(re, (match, num: string, de: string | undefined, unit: string | undefined, adjective: string | undefined, half: string | undefined) => {
    const base = parseNumber(num.trim());
    if (base === null) return match;
    // "e meia" só vale logo depois da medida ("1 xícara e meia").
    const value = (base + (half ? 0.5 : 0)) * factor;
    if (unit && METRIC.test(unit)) return `${formatMetric(value, unit)}${adjective ? ` ${adjective}` : ""}`;
    const formatted = formatHousehold(value);
    // "1/3 de xícara", mas "1 xícara": o "de" fica só antes de frações menores que 1.
    const keepDe = de && value < 1 ? de : "";
    const words = [unit ? adjustUnit(unit, value) : null, adjective ? (PLURAL.has(adjective.toLowerCase()) || SINGULAR.has(adjective.toLowerCase()) ? adjustUnit(adjective, value) : adjective) : null].filter(Boolean);
    return `${formatted}${keepDe}${words.length ? ` ${words.join(" ")}` : ""}`;
  });
}

/** Porções permitidas no seletor (1 a 12). */
export function clampServings(n: unknown, fallback: number): number {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v >= 1 && v <= 12 ? v : fallback;
}

/* ------------------------------ Modo de preparo ------------------------------ */

export type StepTimer = { seconds: number; label: string };

/**
 * Tempos citados num passo ("cozinhe por 10 a 12 minutos", "asse por 1 hora", "30 segundos"):
 * viram botões de cronômetro. Num intervalo, o cronômetro usa o menor tempo (dá para somar 1 min).
 */
export function stepTimers(step: string): StepTimer[] {
  const out: StepTimer[] = [];
  const re = /(\d+(?:[.,]\d+)?)(?:\s*(?:a|-|–|ou)\s*(\d+(?:[.,]\d+)?))?\s*(minutos?|min\b|horas?|h\b|segundos?|seg\b)/gi;
  for (const m of step.matchAll(re)) {
    const a = Number(m[1]!.replace(",", "."));
    const b = m[2] ? Number(m[2].replace(",", ".")) : null;
    const unit = m[3]!.toLowerCase();
    const mult = unit.startsWith("h") ? 3600 : unit.startsWith("seg") ? 1 : 60;
    const seconds = Math.round(a * mult);
    if (seconds < 5 || seconds > 6 * 3600) continue;
    const unitLabel = mult === 3600 ? "h" : mult === 1 ? "s" : "min";
    const label = b ? `${m[1]}–${m[2]} ${unitLabel}` : `${m[1]} ${unitLabel}`;
    if (!out.some((t) => t.seconds === seconds)) out.push({ seconds, label });
  }
  return out;
}

/** "mm:ss" ou "h:mm:ss". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
