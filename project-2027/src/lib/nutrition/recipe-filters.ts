import type { MealSlot, RecipeIngredient } from "@/lib/db/schema";
import { recipeCostTier, type CostTier } from "./cost";
import { recipeFoodGroups, recipeTraits } from "./engine";
import { normalizeText, resolveIngredientKey } from "./ingredients";
import { isMealSlot } from "./slots";

/**
 * Filtros da lista de receitas, todos na URL (compartilháveis e sem JavaScript obrigatório).
 * Funções puras: a página só lê os parâmetros e aplica `matchesRecipeFilters`.
 */
export const TIME_OPTIONS = [10, 20, 30, 45] as const;
const TIME_ALLOWED = [10, 15, 20, 30, 45] as const;
export type TimeLimit = (typeof TIME_ALLOWED)[number];

export const PAGE_SIZE = 24;
const MAX_SHOWN = 400;

export const FLAG_KEYS = ["tenho", "favoritas", "minhas", "vegetariano", "vegano", "semgluten", "semlactose", "proteina", "semfogao", "naogosto"] as const;
export type FlagKey = (typeof FLAG_KEYS)[number];

export const FLAG_LABEL: Record<FlagKey, string> = {
  tenho: "Com o que tenho",
  favoritas: "Favoritas",
  minhas: "Minhas",
  vegetariano: "Vegetarianas",
  vegano: "Veganas",
  semgluten: "Sem glúten",
  semlactose: "Sem lactose",
  proteina: "Com proteína",
  semfogao: "Sem fogão",
  naogosto: "Inclui o que não gosto",
};

/** Preferências mostradas na folha de filtros (as outras ficam na barra principal). */
export const PREFERENCE_FLAGS: FlagKey[] = ["vegetariano", "vegano", "semgluten", "semlactose", "proteina", "semfogao"];

export type RecipeFilters = {
  refeicao?: MealSlot;
  q?: string;
  tempo?: TimeLimit;
  custo?: 1 | 2;
  com?: string;
  sem?: string;
  n: number;
} & Partial<Record<FlagKey, boolean>>;

type Params = Record<string, string | string[] | undefined>;

const text = (value: string | string[] | undefined, max = 60) => (typeof value === "string" ? value.trim().slice(0, max) || undefined : undefined);

export function parseRecipeFilters(sp: Params): RecipeFilters {
  const tempoRaw = Number(text(sp.tempo, 3));
  const legacyQuick = sp.rapidas === "1"; // link antigo "Até 15 min"
  const tempo = (TIME_ALLOWED as readonly number[]).includes(tempoRaw) ? (tempoRaw as TimeLimit) : legacyQuick ? 15 : undefined;
  const custoRaw = Number(text(sp.custo, 1));
  const custo = custoRaw === 1 || custoRaw === 2 ? custoRaw : sp.acessivel === "1" ? 1 : undefined; // "acessivel" = link antigo
  const nRaw = Number(text(sp.n, 4));
  const filters: RecipeFilters = {
    refeicao: typeof sp.refeicao === "string" && isMealSlot(sp.refeicao) ? sp.refeicao : undefined,
    q: text(sp.q),
    tempo,
    custo,
    com: text(sp.com, 80),
    sem: text(sp.sem, 80),
    n: Number.isInteger(nRaw) && nRaw > PAGE_SIZE ? Math.min(nRaw, MAX_SHOWN) : PAGE_SIZE,
  };
  for (const key of FLAG_KEYS) if (sp[key] === "1") filters[key] = true;
  return filters;
}

/** Parâmetros de URL dos filtros (sem os vazios), na mesma ordem sempre. */
export function recipeFiltersEntries(filters: RecipeFilters, patch: Partial<RecipeFilters> = {}): Array<[string, string]> {
  const next = { ...filters, ...patch };
  const entries: Array<[string, string]> = [];
  if (next.refeicao) entries.push(["refeicao", next.refeicao]);
  if (next.q) entries.push(["q", next.q]);
  if (next.tempo) entries.push(["tempo", String(next.tempo)]);
  if (next.custo) entries.push(["custo", String(next.custo)]);
  if (next.com) entries.push(["com", next.com]);
  if (next.sem) entries.push(["sem", next.sem]);
  for (const key of FLAG_KEYS) if (next[key]) entries.push([key, "1"]);
  if (next.n > PAGE_SIZE) entries.push(["n", String(next.n)]);
  return entries;
}

export function recipeFiltersHref(filters: RecipeFilters, patch: Partial<RecipeFilters> = {}): string {
  const qs = new URLSearchParams(recipeFiltersEntries(filters, patch)).toString();
  return `/nutricao/receitas${qs ? `?${qs}` : ""}`;
}

/** Quantos filtros da folha estão ativos (para o selo do botão "Filtros"). */
export function sheetFilterCount(filters: RecipeFilters): number {
  return [filters.tempo, filters.custo, filters.com, filters.sem, filters.naogosto, ...PREFERENCE_FLAGS.map((k) => filters[k])].filter(Boolean).length;
}

/** Filtros ativos, cada um com o link que o remove (mostrados como etiquetas acima da lista). */
export function activeFilterPills(filters: RecipeFilters): Array<{ label: string; href: string }> {
  const reset = { n: PAGE_SIZE };
  const pills: Array<{ label: string; href: string }> = [];
  if (filters.tempo) pills.push({ label: `Até ${filters.tempo} min`, href: recipeFiltersHref(filters, { ...reset, tempo: undefined }) });
  if (filters.custo) pills.push({ label: filters.custo === 1 ? "Custo baixo" : "Custo até médio", href: recipeFiltersHref(filters, { ...reset, custo: undefined }) });
  if (filters.com) pills.push({ label: `Com ${filters.com}`, href: recipeFiltersHref(filters, { ...reset, com: undefined }) });
  if (filters.sem) pills.push({ label: `Sem ${filters.sem}`, href: recipeFiltersHref(filters, { ...reset, sem: undefined }) });
  for (const key of [...PREFERENCE_FLAGS, "naogosto" as const]) {
    if (filters[key]) pills.push({ label: FLAG_LABEL[key], href: recipeFiltersHref(filters, { ...reset, [key]: false }) });
  }
  return pills;
}

const COOKING_WORDS = [
  "fogo",
  "fogao",
  "frigideira",
  "panela",
  "forno",
  "asse",
  "assar",
  "assado",
  "cozinhe",
  "cozinhar",
  "cozido",
  "ferva",
  "ferver",
  "refogue",
  "doure",
  "grelhe",
  "micro ondas",
  "aqueca",
  "frite",
  "salteie",
  "toste",
  "chapa",
  "airfryer",
  "air fryer",
  "vapor",
  "estoure",
  "sanduicheira",
];

/** Receita que não vai ao fogo, forno nem micro-ondas (pelos passos, ou pela etiqueta manual). */
export function isNoCook(recipe: { steps: string[]; tags: string[] }): boolean {
  if (recipe.tags.includes("sem_fogao")) return true;
  const steps = ` ${normalizeText(recipe.steps.join(" "))} `;
  return !COOKING_WORDS.some((w) => steps.includes(` ${w}`));
}

/** Termos de ingrediente ("frango, ovo") → chave do catálogo (quando existe) e texto normalizado. */
export function ingredientTerms(value: string | undefined): Array<{ key: string | null; text: string }> {
  if (!value) return [];
  return value
    .split(/[,;]/)
    .map((t) => normalizeText(t))
    .filter((t) => t.length >= 2)
    .slice(0, 5)
    .map((t) => ({ key: resolveIngredientKey(t), text: t }));
}

function hasIngredient(ingredients: RecipeIngredient[], term: { key: string | null; text: string }, includeOptional: boolean): boolean {
  return ingredients.some((i) => (includeOptional || !i.optional) && ((term.key && i.key === term.key) || normalizeText(i.name).includes(term.text)));
}

export type FilterableRecipe = {
  title: string;
  description: string;
  slots: string[];
  prepMinutes: number;
  ingredients: RecipeIngredient[];
  steps: string[];
  tags: string[];
};

/** Aplica os filtros de conteúdo da receita (os que dependem da pessoa, como favoritas, ficam na página). */
export function matchesRecipeFilters(recipe: FilterableRecipe, filters: RecipeFilters): boolean {
  if (filters.refeicao && !recipe.slots.includes(filters.refeicao)) return false;
  if (filters.tempo && recipe.prepMinutes > filters.tempo) return false;
  if (filters.custo) {
    const tier: CostTier | null = recipeCostTier(recipe);
    if (tier === null || tier > filters.custo) return false;
  }
  for (const term of ingredientTerms(filters.com)) if (!hasIngredient(recipe.ingredients, term, true)) return false;
  for (const term of ingredientTerms(filters.sem)) if (hasIngredient(recipe.ingredients, term, false)) return false;
  if (filters.vegetariano || filters.vegano || filters.semgluten || filters.semlactose) {
    const traits = recipeTraits(recipe);
    if (filters.vegetariano && !traits.vegetarian) return false;
    if (filters.vegano && !traits.vegan) return false;
    if (filters.semgluten && !traits.glutenFree) return false;
    if (filters.semlactose && !traits.lactoseFree) return false;
  }
  if (filters.proteina && recipeFoodGroups(recipe).protein === 0) return false;
  if (filters.semfogao && !isNoCook(recipe)) return false;
  if (filters.q) {
    const q = normalizeText(filters.q);
    if (q && !normalizeText(`${recipe.title} ${recipe.description} ${recipe.ingredients.map((i) => i.name).join(" ")}`).includes(q)) return false;
  }
  return true;
}
