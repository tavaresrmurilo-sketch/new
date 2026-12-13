import type { RecipeIngredient } from "@/lib/db/schema";

/**
 * Custo estimado de uma receita em três faixas (baixo, médio, alto), pelo ingrediente principal
 * mais caro. É uma referência de supermercado no Brasil, não um preço: varia por região e época,
 * e por isso o app nunca mostra valores em reais.
 */
export type CostTier = 1 | 2 | 3;

export const COST_LABEL: Record<CostTier, string> = { 1: "Custo baixo", 2: "Custo médio", 3: "Custo mais alto" };
export const COST_SHORT: Record<CostTier, string> = { 1: "$", 2: "$$", 3: "$$$" };

/** Temperos e itens usados em pouca quantidade não pesam no custo. */
export const SEASONING_KEYS = new Set([
  "sal",
  "agua",
  "pimenta",
  "oregano",
  "alho",
  "cebola",
  "cheiro_verde",
  "fermento",
  "canela",
  "curcuma",
  "azeite",
  "limao",
  "shoyu",
  "paprica",
  "vinagre",
  "gengibre",
]);

/** Itens básicos e baratos, por porção. */
const LOW = new Set([
  "ovo",
  "frango",
  "sardinha",
  "proteina_de_soja",
  "feijao",
  "lentilha",
  "grao_de_bico",
  "ervilha",
  "leite",
  "arroz",
  "aveia",
  "macarrao",
  "farinha_trigo",
  "tapioca",
  "cuscuz",
  "fuba",
  "farinha_mandioca",
  "polvilho",
  "milho",
  "batata",
  "batata_doce",
  "mandioca",
  "inhame",
  "pao",
  "banana",
  "mamao",
  "laranja",
  "melancia",
  "abacaxi",
  "goiaba",
  "maracuja",
  "manga",
  "maca",
  "tomate",
  "cenoura",
  "couve",
  "folhas",
  "abobora",
  "abobrinha",
  "berinjela",
  "beterraba",
  "chuchu",
  "repolho",
  "pepino",
  "quiabo",
  "vagem",
  "pimentao",
  "molho_tomate",
  "amendoim",
  "linhaca",
]);

/** Itens que costumam pesar no bolso, mesmo em porções pequenas. */
const HIGH = new Set(["carne_bovina", "peixe", "camarao", "castanhas", "frutas_vermelhas", "cogumelo", "bebida_de_amendoas"]);

/** Faixa de um ingrediente; o que não está nas listas (ou é personalizado) fica na faixa média. */
export function ingredientCostTier(key: string): CostTier {
  if (LOW.has(key)) return 1;
  if (HIGH.has(key)) return 3;
  return 2;
}

/** Faixa da receita: a do ingrediente obrigatório mais caro (temperos não contam). Sem ingrediente principal, null. */
export function recipeCostTier(recipe: { ingredients: RecipeIngredient[] }): CostTier | null {
  const main = recipe.ingredients.filter((i) => !i.optional && !SEASONING_KEYS.has(i.key));
  if (main.length === 0) return null;
  return main.reduce<CostTier>((max, i) => (ingredientCostTier(i.key) > max ? ingredientCostTier(i.key) : max), 1);
}
