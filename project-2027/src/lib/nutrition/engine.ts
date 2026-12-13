import type { MealSlot, RecipeIngredient, RecipeSubstitution } from "@/lib/db/schema";
import {
  type Allergen,
  type DietaryPattern,
  ALLERGEN_LABEL,
  detectAllergensInText,
  ingredientInfo,
  ingredientLabel,
  isDietCompatible,
  normalizeText,
  resolveIngredientKey,
  violatesDiet,
} from "./ingredients";

/** Chave de ingrediente fora do catálogo (receitas próprias e da IA): "x_" + texto normalizado. */
export function customIngredientKey(name: string): string {
  return `x_${normalizeText(name).replace(/ /g, "_").slice(0, 48)}`;
}

/**
 * Alérgenos de um ingrediente: os do catálogo somados aos citados no nome. Assim um item
 * cadastrado como "mel" mas escrito "mel ou pasta de amendoim" também é bloqueado.
 */
function allergensOf(ing: { key: string; name: string }): Allergen[] {
  const fromName = detectAllergensInText(ing.name);
  const info = ingredientInfo(ing.key);
  if (!info) return fromName;
  return [...new Set([...(info.allergens ?? []), ...fromName])];
}

/**
 * Remove opções de substituição com alérgenos da pessoa ou fora do padrão alimentar
 * (ex.: "pasta de amendoim" nunca aparece para quem tem alergia a amendoim).
 */
export function safeSubstitutions(substitutions: RecipeSubstitution[], profile: Pick<NutritionProfile, "allergies" | "dietaryPattern">): RecipeSubstitution[] {
  const allergies = new Set(profile.allergies);
  const diet = (profile.dietaryPattern || "onivoro") as DietaryPattern;
  return substitutions
    .map((s) => ({ ...s, options: s.options.filter((o) => !detectAllergensInText(o).some((a) => allergies.has(a)) && !violatesDiet(o, diet)) }))
    .filter((s) => s.options.length > 0);
}

export type RecipeLike = {
  id: string;
  title: string;
  description?: string;
  slots: string[];
  prepMinutes: number;
  ingredients: RecipeIngredient[];
  substitutions: RecipeSubstitution[];
  tags: string[];
  source?: string;
};

export type NutritionProfile = {
  allergies: string[];
  dietaryPattern: DietaryPattern | string;
  dislikes: string[];
  likes: string[];
  /** Objetivos do perfil (saude_geral, ganhar_massa…): só influenciam a ordem das sugestões. */
  goals?: string[];
};

export type RecipeEvaluation = {
  recipe: RecipeLike;
  allowed: boolean;
  blockedReasons: string[];
  warnings: string[];
  haveCount: number;
  requiredCount: number;
  coverage: number;
  missing: Array<{ key: string; name: string }>;
  substitutionHints: Array<{ ingredient: string; options: string[] }>;
  /** Por que a receita combina com os objetivos da pessoa (ex.: "Fonte de proteína"). */
  goalHint: string | null;
  score: number;
};

const HARD_ALLERGENS: Allergen[] = ["gluten", "leite", "ovo", "amendoim", "castanhas", "soja", "peixe", "frutos_do_mar", "gergelim"];

export function pantryKeySet(names: string[]): Set<string> {
  const keys = new Set<string>();
  for (const name of names) {
    const key = resolveIngredientKey(name);
    keys.add(key ?? customIngredientKey(name));
  }
  return keys;
}

function isAvailable(key: string, pantry: Set<string>): boolean {
  return pantry.has(key) || Boolean(ingredientInfo(key)?.staple);
}

const LEGUMES = new Set(["feijao", "lentilha", "grao_de_bico", "ervilha"]);

/** Grupos de alimentos da receita (contagem de ingredientes obrigatórios). Sem calorias. */
export function recipeFoodGroups(recipe: Pick<RecipeLike, "ingredients">): { protein: number; produce: number; grains: number } {
  let protein = 0;
  let produce = 0;
  let grains = 0;
  for (const ing of recipe.ingredients) {
    if (ing.optional) continue;
    const info = ingredientInfo(ing.key);
    if (!info) continue;
    if (info.category === "proteinas" || info.category === "laticinios" || LEGUMES.has(ing.key)) protein++;
    if (info.category === "hortifruti") produce++;
    if ((info.category === "graos" && !LEGUMES.has(ing.key)) || info.category === "padaria") grains++;
  }
  return { protein, produce, grains };
}

type FoodGroups = ReturnType<typeof recipeFoodGroups>;

/**
 * Como cada objetivo influencia as sugestões: um pequeno bônus (a cobertura pela despensa
 * continua mandando) e uma frase curta para explicar a escolha. Nada de calorias ou restrição.
 */
const GOAL_RULES: Record<string, (g: FoodGroups) => { bonus: number; hint: string } | null> = {
  ganhar_massa: (g) => (g.protein > 0 ? { bonus: g.grains > 0 ? 8 : 6, hint: "Fonte de proteína" } : null),
  perder_peso: (g) => (g.produce >= 2 ? { bonus: g.protein > 0 ? 8 : 6, hint: "Rica em vegetais" } : null),
  alimentacao: (g) => (g.produce >= 1 ? { bonus: 6, hint: "Com frutas, verduras ou legumes" } : null),
  saude_geral: (g) => (g.produce >= 1 ? { bonus: 4, hint: "Com frutas, verduras ou legumes" } : null),
  energia: (g) => (g.grains > 0 && (g.produce > 0 || g.protein > 0) ? { bonus: 5, hint: "Energia que sustenta" } : null),
  condicionamento: (g) => (g.grains > 0 && g.protein > 0 ? { bonus: 5, hint: "Carboidrato e proteína" } : null),
  desempenho: (g) => (g.grains > 0 && g.protein > 0 ? { bonus: 6, hint: "Carboidrato e proteína" } : null),
};

export function goalMatch(recipe: Pick<RecipeLike, "ingredients">, goals: string[] | undefined): { bonus: number; hint: string | null } {
  if (!goals || goals.length === 0) return { bonus: 0, hint: null };
  const groups = recipeFoodGroups(recipe);
  let best: { bonus: number; hint: string | null } = { bonus: 0, hint: null };
  for (const goal of goals) {
    const r = GOAL_RULES[goal]?.(groups);
    if (r && r.bonus > best.bonus) best = r;
  }
  return best;
}

/** Características derivadas dos ingredientes (não dependem do perfil). */
/** Ingredientes básicos que costumam ser baratos no Brasil (filtro "Acessível"; preços variam). */
const BUDGET_KEYS = new Set([
  "ovo",
  "frango",
  "sardinha",
  "feijao",
  "lentilha",
  "leite",
  "arroz",
  "aveia",
  "macarrao",
  "farinha_trigo",
  "tapioca",
  "cuscuz",
  "milho",
  "batata",
  "batata_doce",
  "mandioca",
  "pao",
  "banana",
  "mamao",
  "laranja",
  "tomate",
  "cenoura",
  "couve",
  "folhas",
  "abobora",
  "beterraba",
  "molho_tomate",
]);
/** Temperos e itens usados em pouca quantidade não pesam no custo. */
const SEASONING_KEYS = new Set(["sal", "agua", "pimenta", "oregano", "alho", "cebola", "cheiro_verde", "fermento", "canela", "curcuma", "azeite", "limao", "shoyu"]);

/** Receita feita só com ingredientes básicos e baratos (os temperos não contam). */
export function isBudgetFriendly(recipe: Pick<RecipeLike, "ingredients">): boolean {
  const main = recipe.ingredients.filter((i) => !i.optional && !SEASONING_KEYS.has(i.key)).map((i) => i.key);
  return main.length > 0 && main.every((k) => BUDGET_KEYS.has(k));
}

export function recipeTraits(recipe: Pick<RecipeLike, "ingredients" | "prepMinutes">) {
  const required = recipe.ingredients.filter((i) => !i.optional).map((i) => i.key);
  const allergens = new Set<Allergen>();
  for (const ing of recipe.ingredients.filter((i) => !i.optional)) for (const a of allergensOf(ing)) allergens.add(a);
  // Só afirmamos "vegetariano"/"vegano" quando todos os ingredientes estão no catálogo.
  const allKnown = required.every((k) => ingredientInfo(k));
  return {
    allergens: [...allergens],
    vegetarian: allKnown && isDietCompatible(required, "vegetariano"),
    vegan: allKnown && isDietCompatible(required, "vegano"),
    glutenFree: !allergens.has("gluten"),
    lactoseFree: !allergens.has("lactose"),
    quick: recipe.prepMinutes <= 10,
    budget: isBudgetFriendly(recipe),
  };
}

export function evaluateRecipe(recipe: RecipeLike, pantry: Set<string>, profile: NutritionProfile): RecipeEvaluation {
  const allergies = new Set(profile.allergies);
  const required = recipe.ingredients.filter((i) => !i.optional);
  const optional = recipe.ingredients.filter((i) => i.optional);
  const blockedReasons: string[] = [];
  const warnings: string[] = [];

  // Alergias: bloqueio rígido para ingredientes obrigatórios.
  const lactoseItems: string[] = [];
  for (const ing of required) {
    for (const allergen of allergensOf(ing)) {
      if (allergen === "lactose") {
        if (allergies.has("lactose") && !allergies.has("leite")) lactoseItems.push(ing.name.toLowerCase());
        continue;
      }
      if (HARD_ALLERGENS.includes(allergen) && allergies.has(allergen)) {
        blockedReasons.push(`Contém ${ALLERGEN_LABEL[allergen].toLowerCase()} (${ing.name.toLowerCase()})`);
      }
    }
  }
  // Alergia não tem meio-termo: ingrediente opcional com alérgeno também bloqueia a receita
  // (evita que o nome ou a foto da receita induzam ao consumo e reduz o risco de contaminação).
  for (const ing of optional) {
    for (const allergen of allergensOf(ing)) {
      if (allergen === "lactose") {
        if (allergies.has("lactose") && !allergies.has("leite")) lactoseItems.push(ing.name.toLowerCase());
        continue;
      }
      if (HARD_ALLERGENS.includes(allergen) && allergies.has(allergen)) {
        blockedReasons.push(`Contém ${ALLERGEN_LABEL[allergen].toLowerCase()} (${ing.name.toLowerCase()}, mesmo como opcional)`);
      }
    }
  }
  if (lactoseItems.length > 0) {
    warnings.push(`Use versões sem lactose: ${[...new Set(lactoseItems)].join(", ")}.`);
  }

  // Padrão alimentar.
  const diet = (profile.dietaryPattern || "onivoro") as DietaryPattern;
  if (!isDietCompatible(required.map((i) => i.key), diet)) {
    blockedReasons.push("Não combina com o seu padrão alimentar");
  }

  // Cobertura pela despensa.
  const have = required.filter((i) => isAvailable(i.key, pantry));
  const missingItems = required.filter((i) => !isAvailable(i.key, pantry));
  const coverage = required.length === 0 ? 1 : have.length / required.length;

  // Preferências.
  const dislikedKeys = new Set(profile.dislikes.map((d) => resolveIngredientKey(d)).filter(Boolean) as string[]);
  const likedKeys = new Set(profile.likes.map((d) => resolveIngredientKey(d)).filter(Boolean) as string[]);
  let preference = 0;
  for (const ing of required) {
    if (dislikedKeys.has(ing.key)) {
      preference -= 40;
      warnings.push(`Leva ${ing.name.toLowerCase()}, que você marcou como não gosta.`);
    }
    if (likedKeys.has(ing.key)) preference += 8;
  }

  const substitutionHints = safeSubstitutions(recipe.substitutions, profile).filter((s) =>
    missingItems.some((m) => {
      const key = resolveIngredientKey(s.ingredient);
      return key ? key === m.key : s.ingredient.toLowerCase().includes(m.name.toLowerCase().split(" ")[0]);
    }),
  );

  const goal = goalMatch(recipe, profile.goals);
  // Pontos da despensa: só ingredientes que não são básicos (sal, água, azeite) contam. Sem nada
  // cadastrado em casa, o termo é neutro — senão receitas com poucos ingredientes (ex.: cuscuz com
  // ovo) ganhariam sempre e o cardápio ficaria repetitivo.
  const essentials = required.filter((i) => !ingredientInfo(i.key)?.staple);
  const pantryScore =
    pantry.size === 0
      ? 50
      : (essentials.length === 0 ? 100 : (essentials.filter((i) => pantry.has(i.key)).length / essentials.length) * 100) - missingItems.length * 6 + (have.length > 0 ? 2 : 0);
  const score = pantryScore + preference - Math.max(0, recipe.prepMinutes - 20) * 0.3 + goal.bonus;

  return {
    recipe,
    allowed: blockedReasons.length === 0,
    blockedReasons,
    warnings,
    haveCount: have.length,
    requiredCount: required.length,
    coverage,
    missing: missingItems.map((m) => ({ key: m.key, name: ingredientInfo(m.key) ? ingredientLabel(m.key) : m.name })),
    substitutionHints,
    goalHint: goal.hint,
    score,
  };
}

export type SuggestOptions = {
  recipes: RecipeLike[];
  pantry: Set<string>;
  profile: NutritionProfile;
  slot?: MealSlot;
  maxPrepMinutes?: number;
  /** Só receitas que dá para fazer com o que tem (até 1 ingrediente faltando). */
  onlyWithPantry?: boolean;
  recentRecipeIds?: string[];
  limit?: number;
  /**
   * Semente do rodízio (ex.: a data). Receitas com pontuação parecida se revezam de um dia para o
   * outro, sempre na mesma ordem durante o dia. Sem semente, a ordem é só pela pontuação.
   */
  seed?: string;
};

/** Pontos de variação do rodízio diário (bem menos que a diferença de ter os ingredientes). */
export const VARIETY_POINTS = 14;

/** Hash FNV-1a de 32 bits → número entre 0 e 1 (estável para a mesma entrada). */
export function hash01(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0xffffffff;
}

const FAMILY_STOP = new Set(["de", "da", "do", "das", "dos", "com", "e", "a", "o", "ao", "na", "no", "em", "mini", "prato", "rapido", "rapida", "facil", "caseiro", "caseira"]);
const FAMILY_ALIAS: Record<string, string> = { ovos: "ovo", omeletes: "omelete", panquecas: "panqueca", saladas: "salada", sopas: "sopa", wraps: "wrap", crepiocas: "crepioca", tapiocas: "tapioca", bolinhos: "bolinho" };

/**
 * Família do prato (cuscuz, tapioca, omelete, sopa...), para variar o cardápio além da receita
 * exata: três receitas de cuscuz na mesma semana ainda parecem repetição. Usa a etiqueta
 * "familia:..." quando a receita tem; senão, a primeira palavra do nome.
 */
export function recipeFamily(recipe: Pick<RecipeLike, "title" | "tags">): string {
  const tagged = recipe.tags.find((t) => t.startsWith("familia:"));
  if (tagged) return tagged.slice("familia:".length);
  const first = normalizeText(recipe.title)
    .split(" ")
    .find((w) => w.length > 1 && !FAMILY_STOP.has(w));
  return first ? (FAMILY_ALIAS[first] ?? first) : normalizeText(recipe.title);
}

export function suggestRecipes(options: SuggestOptions): RecipeEvaluation[] {
  const recent = new Set(options.recentRecipeIds ?? []);
  const recentFamilies = new Set(options.recipes.filter((r) => recent.has(r.id)).map(recipeFamily));
  const results: RecipeEvaluation[] = [];
  for (const recipe of options.recipes) {
    if (options.slot && !recipe.slots.includes(options.slot)) continue;
    if (options.maxPrepMinutes && recipe.prepMinutes > options.maxPrepMinutes) continue;
    const evaluation = evaluateRecipe(recipe, options.pantry, options.profile);
    if (!evaluation.allowed) continue;
    if (options.onlyWithPantry && evaluation.missing.length > 1) continue;
    if (recent.has(recipe.id)) evaluation.score -= 15;
    else if (recentFamilies.has(recipeFamily(recipe))) evaluation.score -= 6;
    if (options.seed) evaluation.score += hash01(`${options.seed}|${recipe.id}`) * VARIETY_POINTS;
    results.push(evaluation);
  }
  results.sort((a, b) => b.score - a.score || a.recipe.prepMinutes - b.recipe.prepMinutes);
  return results.slice(0, options.limit ?? 6);
}

/** Itens que faltam para um conjunto de receitas, sem repetição (lista de compras). */
export function aggregateMissing(evaluations: RecipeEvaluation[]): Array<{ key: string; name: string; recipes: string[] }> {
  const map = new Map<string, { key: string; name: string; recipes: string[] }>();
  for (const evaluation of evaluations) {
    for (const item of evaluation.missing) {
      const entry = map.get(item.key) ?? { key: item.key, name: item.name, recipes: [] };
      if (!entry.recipes.includes(evaluation.recipe.title)) entry.recipes.push(evaluation.recipe.title);
      map.set(item.key, entry);
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Etiquetas calculadas a partir dos ingredientes, somadas às etiquetas manuais da receita. */
export function computeRecipeTags(recipe: Pick<RecipeLike, "ingredients" | "prepMinutes">, baseTags: string[] = []): string[] {
  const traits = recipeTraits(recipe);
  const tags = new Set(baseTags);
  if (traits.vegan) tags.add("vegano");
  if (traits.vegetarian) tags.add("vegetariano");
  if (traits.glutenFree) tags.add("sem_gluten");
  if (traits.lactoseFree) tags.add("sem_lactose");
  if (traits.quick) tags.add("rapido");
  if (traits.budget) tags.add("acessivel");
  return [...tags];
}

export const TAG_LABEL: Record<string, string> = {
  vegano: "Vegano",
  vegetariano: "Vegetariano",
  sem_gluten: "Sem glúten",
  sem_lactose: "Sem lactose",
  rapido: "Rápido",
  acessivel: "Acessível",
  sem_fogao: "Sem fogão",
  marmita: "Bom para marmita",
  forno: "Forno",
  microondas: "Micro-ondas",
  ia: "Criada pela IA",
};

/** Todos os alérgenos da receita, inclusive dos ingredientes opcionais (para exibição). */
export function allRecipeAllergens(ingredients: RecipeLike["ingredients"]): Allergen[] {
  const set = new Set<Allergen>();
  for (const ing of ingredients) for (const a of allergensOf(ing)) set.add(a);
  return [...set];
}
