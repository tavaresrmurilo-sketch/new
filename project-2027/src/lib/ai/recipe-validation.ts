import type { MealSlot, RecipeIngredient, RecipeSubstitution } from "@/lib/db/schema";
import { computeRecipeTags, customIngredientKey, evaluateRecipe, recipeTraits, type NutritionProfile } from "@/lib/nutrition/engine";
import { ALLERGEN_LABEL, detectAllergensInText, normalizeText, resolveIngredientKey, type Allergen, type DietaryPattern } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS } from "@/lib/nutrition/slots";

/**
 * Validação das receitas criadas pela IA antes de salvar. Independe da IA: mesmo que o modelo
 * erre, nada com alérgeno do atleta, fora do padrão alimentar ou com metas de dieta é gravado.
 */

export type RawAiRecipe = {
  title: string;
  description: string;
  prepMinutes: number;
  servings: number;
  slots: string[];
  ingredients: Array<{ name: string; quantity: string; optional: boolean }>;
  steps: string[];
  substitutions: Array<{ ingredient: string; options: string[] }>;
  tips: string;
};

export type ValidatedRecipe = {
  title: string;
  description: string;
  prepMinutes: number;
  servings: number;
  slots: MealSlot[];
  ingredients: RecipeIngredient[];
  steps: string[];
  substitutions: RecipeSubstitution[];
  tips: string;
  tags: string[];
  allergens: string[];
};

const MEAT = ["carne", "frango", "bife", "porco", "suino", "lombo", "presunto", "bacon", "linguica", "salsicha", "peru", "mortadela", "salame", "calabresa", "costela", "picanha", "file mignon", "hamburguer", "almondega", "charque", "carne seca", "figado"];
const FISH = ["peixe", "atum", "sardinha", "salmao", "tilapia", "merluza", "bacalhau", "pescada", "camarao", "lula", "polvo", "marisco", "anchova"];
const ANIMAL_PRODUCTS = ["ovo", "ovos", "clara", "gema", "leite", "queijo", "iogurte", "requeijao", "manteiga", "creme de leite", "nata", "mel", "whey", "ricota", "cottage", "mussarela", "mucarela", "parmesao", "gelatina", "maionese", "leite condensado"];
const PLANT_QUALIFIERS = ["vegetal", "vegetais", "vegano", "vegana", "de soja", "de aveia", "de amendoas", "de coco", "de arroz", "de castanha", "plant based"];
/** Linguagem de dieta restritiva que não deve aparecer (atleta adolescente). */
const DIET_TALK = /\b(caloria|calorias|kcal|deficit|emagrec|perder peso|perda de peso|secar|low carb|jejum|detox|light|diet\b|macros?|contagem)\b/;

function hasWord(text: string, words: string[]): boolean {
  const n = ` ${normalizeText(text)} `;
  return words.some((w) => n.includes(` ${normalizeText(w)} `) || n.includes(` ${normalizeText(w)}s `));
}

/** Detecta origem animal em texto livre (para ingredientes fora do catálogo). */
export function violatesDiet(text: string, diet: DietaryPattern): boolean {
  if (diet === "onivoro") return false;
  if (hasWord(text, MEAT)) return true;
  if (diet === "pescetariano") return false;
  if (hasWord(text, FISH)) return true;
  if (diet === "vegetariano") return false;
  if (hasWord(text, ANIMAL_PRODUCTS) && !hasWord(text, PLANT_QUALIFIERS)) return true;
  return false;
}

function clamp(n: number, min: number, max: number, fallback: number) {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

const cut = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

export function validateAiRecipe(raw: RawAiRecipe, profile: NutritionProfile): { ok: true; recipe: ValidatedRecipe } | { ok: false; reason: string } {
  const allergies = new Set(profile.allergies as Allergen[]);
  const diet = (profile.dietaryPattern || "onivoro") as DietaryPattern;
  const title = cut(raw.title ?? "", 80);
  if (title.length < 3) return { ok: false, reason: "sem título" };

  const ingredients: RecipeIngredient[] = [];
  for (const item of (raw.ingredients ?? []).slice(0, 30)) {
    const name = cut(item.name ?? "", 60);
    if (name.length < 2) continue;
    const ing: RecipeIngredient = { key: resolveIngredientKey(name) ?? customIngredientKey(name), name: name.charAt(0).toUpperCase() + name.slice(1) };
    const quantity = cut(item.quantity ?? "", 40);
    if (quantity) ing.quantity = quantity;
    if (item.optional) ing.optional = true;
    ingredients.push(ing);
  }
  const steps = (raw.steps ?? []).map((s) => cut(s, 400).replace(/^\d+\s*[.)-]\s*/, "")).filter((s) => s.length > 2).slice(0, 20);
  if (ingredients.length === 0 || steps.length === 0) return { ok: false, reason: "incompleta" };

  const slots = [...new Set((raw.slots ?? []).filter((s): s is MealSlot => (MEAL_SLOTS as readonly string[]).includes(s)))];
  const description = cut(raw.description ?? "", 240);
  const tipsRaw = cut(raw.tips ?? "", 500);
  const prepMinutes = clamp(raw.prepMinutes, 1, 240, 20);
  const servings = clamp(raw.servings, 1, 12, 1);

  // 1) Regras do catálogo (alérgenos conhecidos, inclusive em opcionais, e padrão alimentar).
  const evaluation = evaluateRecipe(
    { id: "ia", title, description, slots, prepMinutes, ingredients, substitutions: [], tags: [] },
    new Set(),
    profile,
  );
  if (!evaluation.allowed) return { ok: false, reason: evaluation.blockedReasons.join("; ") };

  // 2) Texto livre: título, descrição, ingredientes e passos não podem citar alérgenos do atleta.
  const coreText = [title, description, ...ingredients.map((i) => `${i.name} ${i.quantity ?? ""}`), ...steps].join(" \n ");
  const found = detectAllergensInText(coreText).filter((a) => allergies.has(a) && a !== "lactose");
  if (found.length > 0) return { ok: false, reason: `menciona ${found.map((a) => ALLERGEN_LABEL[a].toLowerCase()).join(", ")}` };
  if (allergies.has("lactose") && !allergies.has("leite")) {
    const lactose = ingredients.filter((i) => detectAllergensInText(i.name).includes("lactose"));
    if (lactose.length > 0) return { ok: false, reason: "leva laticínio com lactose" };
  }

  // 3) Padrão alimentar também para ingredientes fora do catálogo.
  if (ingredients.some((i) => violatesDiet(i.name, diet))) return { ok: false, reason: "fora do padrão alimentar" };

  // 4) Sem linguagem de dieta restritiva.
  if (DIET_TALK.test(normalizeText(`${title} ${description} ${tipsRaw} ${steps.join(" ")}`))) return { ok: false, reason: "linguagem de dieta restritiva" };

  // Substituições e dicas: remove o que tiver alérgeno ou fugir do padrão, sem descartar a receita.
  const safe = (t: string) => !detectAllergensInText(t).some((a) => allergies.has(a)) && !violatesDiet(t, diet);
  const substitutions: RecipeSubstitution[] = (raw.substitutions ?? [])
    .slice(0, 8)
    .map((s) => ({ ingredient: cut(s.ingredient ?? "", 60), options: (s.options ?? []).map((o) => cut(o, 60)).filter((o) => o && safe(o)).slice(0, 4) }))
    .filter((s) => s.ingredient && s.options.length > 0);
  const tips = safe(tipsRaw) ? tipsRaw : "";

  const base = { ingredients, prepMinutes };
  const allergens = new Set<string>(recipeTraits(base).allergens);
  for (const i of ingredients.filter((x) => !x.optional)) for (const a of detectAllergensInText(i.name)) allergens.add(a);

  return {
    ok: true,
    recipe: {
      title,
      description,
      prepMinutes,
      servings,
      slots: slots.length ? slots : ["almoco"],
      ingredients,
      steps,
      substitutions,
      tips,
      tags: computeRecipeTags(base),
      allergens: [...allergens],
    },
  };
}
