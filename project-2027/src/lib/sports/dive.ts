/**
 * Regras de salto ornamental (numeração da World Aquatics) e cálculo de notas.
 * O grau de dificuldade (GD) é sempre informado pelo atleta — o app não inventa tabelas.
 */

export const DIVE_DIRECTION: Record<string, string> = {
  "1": "Frente",
  "2": "Costas",
  "3": "Revirado",
  "4": "Para dentro",
};

export const DIVE_GROUP: Record<string, string> = {
  "1": "Frente",
  "2": "Costas",
  "3": "Revirado",
  "4": "Para dentro",
  "5": "Parafuso",
  "6": "Equilíbrio",
};

export const DIVE_POSITION: Record<string, string> = {
  A: "esticado",
  B: "carpado",
  C: "grupado",
  D: "livre",
};

const DIVE_CODE_RE = /^(?:[1-4][01][1-9]|5[1-4][1-9][1-9]|6[1-3][1-9][1-9]?)[ABCD]$/;

export function normalizeDiveCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidDiveCode(code: string): boolean {
  return DIVE_CODE_RE.test(normalizeDiveCode(code));
}

function somersaults(halves: number): string {
  if (halves === 1) return "meio mortal";
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  const n = half ? `${whole}½` : `${whole}`;
  return `${n} ${halves === 2 || (whole === 1 && half) ? "mortal" : "mortais"}`;
}

function twists(halves: number): string {
  if (halves === 1) return "meio parafuso";
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  const n = half ? `${whole}½` : `${whole}`;
  return `${n} ${halves === 2 || (whole === 1 && half) ? "parafuso" : "parafusos"}`;
}

export type ParsedDive = {
  code: string;
  group: string;
  groupLabel: string;
  position: string;
  positionLabel: string;
  description: string;
};

/** Interpreta o código do salto. Ex.: 105B → "Frente · 2½ mortais · carpado". */
export function parseDiveCode(input: string): ParsedDive | null {
  const code = normalizeDiveCode(input);
  if (!DIVE_CODE_RE.test(code)) return null;
  const digits = code.slice(0, -1);
  const position = code.slice(-1);
  const group = digits[0];
  const parts: string[] = [];

  if (group >= "1" && group <= "4") {
    parts.push(DIVE_DIRECTION[group]);
    if (digits[1] === "1") parts.push("voo");
    parts.push(somersaults(Number(digits[2])));
  } else if (group === "5") {
    parts.push(DIVE_DIRECTION[digits[1]]);
    parts.push(somersaults(Number(digits[2])));
    parts.push(twists(Number(digits[3])));
  } else {
    const dir = digits[1] === "1" ? "frente" : digits[1] === "2" ? "costas" : "revirado";
    parts.push(`Equilíbrio de ${dir}`);
    parts.push(somersaults(Number(digits[2])));
    if (digits[3]) parts.push(twists(Number(digits[3])));
  }
  parts.push(DIVE_POSITION[position]);

  return {
    code,
    group,
    groupLabel: DIVE_GROUP[group],
    position,
    positionLabel: DIVE_POSITION[position],
    description: parts.join(" · "),
  };
}

export function isValidJudgeScore(score: number): boolean {
  return Number.isFinite(score) && score >= 0 && score <= 10 && Math.round(score * 2) === score * 2;
}

export type DiveScoreResult = {
  kept: number[];
  dropped: number[];
  sum: number;
  total: number;
};

/**
 * Nota final de um salto individual: 3 árbitros somam todas as notas; com 5 descarta-se a maior
 * e a menor; com 7, as duas maiores e as duas menores. A soma das notas restantes × GD.
 */
export function computeDiveTotal(scores: number[], difficulty: number): DiveScoreResult | null {
  if (![3, 5, 7].includes(scores.length)) return null;
  if (!scores.every(isValidJudgeScore)) return null;
  if (!Number.isFinite(difficulty) || difficulty < 1 || difficulty > 5) return null;
  const sorted = [...scores].sort((a, b) => a - b);
  const drop = scores.length === 3 ? 0 : scores.length === 5 ? 1 : 2;
  const kept = sorted.slice(drop, sorted.length - drop);
  const dropped = [...sorted.slice(0, drop), ...sorted.slice(sorted.length - drop)];
  const sum = kept.reduce((a, b) => a + b, 0);
  return { kept, dropped, sum, total: Math.round(sum * difficulty * 100) / 100 };
}

export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
