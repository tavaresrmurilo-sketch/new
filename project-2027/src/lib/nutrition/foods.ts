/**
 * Alimentos e informação nutricional. Base: TACO (NEPA/UNICAMP), por 100 g de parte comestível,
 * com medidas caseiras da POF/IBGE. O que a tabela não publica fica "sem dado" (null), nunca zero,
 * e as somas avisam quando algum item não tem o valor. Os números são referências de tabela, não
 * medições do prato. Módulo puro.
 */
import { TACO_CATEGORIES, TACO_FOODS, TACO_MEASURES, type TacoRow } from "@/lib/nutrition/taco-data";

export const TACO_CITATION = "TACO — Tabela Brasileira de Composição de Alimentos, 4ª ed. (NEPA/UNICAMP, 2011)";
export const POF_CITATION = "Medidas caseiras: IBGE, POF 2008-2009";
export const OFF_CITATION = "Dados de produtos: Open Food Facts (ODbL)";

export type NutrientKey = "kcal" | "proteinG" | "fatG" | "carbsG" | "fiberG" | "calciumMg" | "ironMg" | "sodiumMg";
export type NutrientValue = number | null | "Tr";
export type Nutrients = Record<NutrientKey, NutrientValue>;

export const NUTRIENT_KEYS: NutrientKey[] = ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "calciumMg", "ironMg", "sodiumMg"];

export const NUTRIENT_INFO: Record<NutrientKey, { label: string; unit: string; digits: number }> = {
  kcal: { label: "Energia", unit: "kcal", digits: 0 },
  proteinG: { label: "Proteínas", unit: "g", digits: 1 },
  carbsG: { label: "Carboidratos", unit: "g", digits: 1 },
  fatG: { label: "Gorduras", unit: "g", digits: 1 },
  fiberG: { label: "Fibras", unit: "g", digits: 1 },
  calciumMg: { label: "Cálcio", unit: "mg", digits: 0 },
  ironMg: { label: "Ferro", unit: "mg", digits: 1 },
  sodiumMg: { label: "Sódio", unit: "mg", digits: 0 },
};

export type Measure = { label: string; grams: number };

export type Food = {
  tacoId: number;
  name: string;
  category: string;
  per100: Nutrients;
  measures: Measure[];
};

function toFood(row: TacoRow): Food {
  const [tacoId, name, category, kcal, proteinG, fatG, carbsG, fiberG, calciumMg, ironMg, sodiumMg] = row;
  return {
    tacoId,
    name,
    category: TACO_CATEGORIES[category] ?? "Outros",
    per100: { kcal, proteinG, fatG, carbsG, fiberG, calciumMg, ironMg, sodiumMg },
    measures: (TACO_MEASURES[tacoId] ?? []).map(([label, grams]) => ({ label, grams })),
  };
}

const BY_ID = new Map(TACO_FOODS.map((row) => [row[0], row]));

export function getFood(tacoId: number): Food | null {
  const row = BY_ID.get(tacoId);
  return row ? toFood(row) : null;
}

const normalizeQuery = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const STOPWORDS = new Set(["de", "da", "do", "das", "dos", "com", "e", "em", "a", "o", "ao"]);
/** Nomes regionais → como aparecem na TACO. */
const SYNONYMS: Record<string, string> = {
  aipim: "mandioca",
  macaxeira: "mandioca",
  jerimum: "abobora",
  bergamota: "tangerina",
  mexerica: "tangerina",
};

const INDEX = TACO_FOODS.map((row) => ({ row, tokens: normalizeQuery(row[1]).split(" ") }));

/**
 * Busca por nome em português, sem acento e por prefixo de palavra ("arroz coz" acha "Arroz, tipo 1,
 * cozido"). Todas as palavras da busca precisam aparecer; nomes mais curtos e que começam pela
 * primeira palavra vêm antes.
 */
export function searchFoods(query: string, limit = 20): Food[] {
  const terms = normalizeQuery(query)
    .split(" ")
    .filter((t) => t.length > 0 && !STOPWORDS.has(t))
    .map((t) => SYNONYMS[t] ?? t);
  if (terms.length === 0) return [];
  const scored: Array<{ row: TacoRow; score: number }> = [];
  for (const { row, tokens } of INDEX) {
    let ok = true;
    let score = 0;
    for (const term of terms) {
      const exact = tokens.includes(term);
      const prefix = exact || tokens.some((t) => t.startsWith(term));
      const inner = !prefix && term.length >= 4 && tokens.some((t) => t.includes(term));
      if (!prefix && !inner) {
        ok = false;
        break;
      }
      score += exact ? 3 : prefix ? 2 : 1;
    }
    if (!ok) continue;
    if (tokens[0]?.startsWith(terms[0])) score += 4;
    score -= row[1].length / 40;
    scored.push({ row, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.row[1].localeCompare(b.row[1], "pt-BR"))
    .slice(0, limit)
    .map(({ row }) => toFood(row));
}

/** Valores para `grams` gramas (null continua null; traço continua traço). */
export function scaleNutrients(per100: Nutrients, grams: number): Nutrients {
  const out = {} as Nutrients;
  for (const key of NUTRIENT_KEYS) {
    const v = per100[key];
    out[key] = typeof v === "number" ? Math.round(((v * grams) / 100) * 100) / 100 : v;
  }
  return out;
}

export type NutrientTotals = { totals: Record<NutrientKey, number>; incomplete: NutrientKey[]; count: number };

/**
 * Soma dos itens. Traço conta como zero. Se algum item não tem um valor (null), a soma daquele
 * nutriente é um mínimo — e `incomplete` diz quais.
 */
export function sumNutrients(items: ReadonlyArray<Partial<Record<NutrientKey, NutrientValue | undefined>>>): NutrientTotals {
  const totals = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>;
  const incomplete = new Set<NutrientKey>();
  for (const item of items) {
    for (const key of NUTRIENT_KEYS) {
      const v = item[key];
      if (typeof v === "number") totals[key] += v;
      else if (v === null || v === undefined) incomplete.add(key);
    }
  }
  for (const key of NUTRIENT_KEYS) totals[key] = Math.round(totals[key] * 10) / 10;
  return { totals, incomplete: NUTRIENT_KEYS.filter((k) => incomplete.has(k)), count: items.length };
}

/** "128 kcal", "2,5 g", "traços", "sem dado". */
export function formatNutrient(key: NutrientKey, value: NutrientValue | undefined): string {
  if (value === "Tr") return "traços";
  if (value === null || value === undefined) return "sem dado";
  const { unit, digits } = NUTRIENT_INFO[key];
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 })} ${unit}`;
}

/** Grupos simples para mostrar a variedade do dia (sem números). */
export const FOOD_GROUPS = [
  { key: "frutas", label: "Frutas" },
  { key: "verduras", label: "Verduras e legumes" },
  { key: "cereais", label: "Cereais, pães e tubérculos" },
  { key: "leguminosas", label: "Feijões e leguminosas" },
  { key: "proteinas", label: "Carnes, peixes e ovos" },
  { key: "leite", label: "Leite e derivados" },
  { key: "castanhas", label: "Castanhas e sementes" },
] as const;

export type FoodGroup = (typeof FOOD_GROUPS)[number]["key"] | "outros";

export function foodGroupOf(category: string): FoodGroup {
  switch (category) {
    case "Frutas e derivados":
      return "frutas";
    case "Verduras, hortaliças e derivados":
      return "verduras";
    case "Cereais e derivados":
      return "cereais";
    case "Leguminosas e derivados":
      return "leguminosas";
    case "Carnes e derivados":
    case "Pescados e frutos do mar":
    case "Ovos e derivados":
      return "proteinas";
    case "Leite e derivados":
      return "leite";
    case "Nozes e sementes":
      return "castanhas";
    default:
      return "outros";
  }
}
