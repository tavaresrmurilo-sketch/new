import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { foodEntries, meals, pantryItems, recipeFavorites, recipes, shoppingItems, type Meal, type MealSlot, type Profile, type Recipe } from "@/lib/db/schema";
import { evaluateRecipe, pantryKeySet, suggestRecipes, type NutritionProfile, type RecipeEvaluation, type RecipeLike } from "@/lib/nutrition/engine";

export function nutritionProfile(profile: Profile): NutritionProfile {
  return {
    allergies: profile.allergies,
    dietaryPattern: profile.dietaryPattern,
    dislikes: profile.dislikes,
    likes: profile.likes,
    goals: profile.goals,
  };
}

export function toRecipeLike(r: Recipe): RecipeLike {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    slots: r.slots,
    prepMinutes: r.prepMinutes,
    ingredients: r.ingredients,
    substitutions: r.substitutions,
    tags: r.tags,
    source: r.source,
  };
}

export async function getPantry(userId: string) {
  return db.select().from(pantryItems).where(eq(pantryItems.userId, userId)).orderBy(asc(pantryItems.category), asc(pantryItems.name));
}

/** Só os nomes, na mesma ordem: é o que as sugestões de receita usam. */
async function getPantryNames(userId: string): Promise<string[]> {
  const rows = await db.select({ name: pantryItems.name }).from(pantryItems).where(eq(pantryItems.userId, userId)).orderBy(asc(pantryItems.category), asc(pantryItems.name));
  return rows.map((row) => row.name);
}

/**
 * Biblioteca de receitas do app (user_id nulo): é igual para todas as contas e só muda a cada
 * publicação (scripts/migrate.ts), então fica em memória por 10 minutos em cada instância. Nenhum
 * dado de pessoa entra neste cache; as receitas próprias são sempre lidas do banco.
 */
const LIBRARY_TTL_MS = 10 * 60_000;
let libraryCache: { at: number; rows: Promise<Recipe[]> } | null = null;

function libraryRecipes(): Promise<Recipe[]> {
  if (!libraryCache || Date.now() - libraryCache.at > LIBRARY_TTL_MS) {
    // `.then` transforma a consulta (que roda de novo a cada `await`) numa Promise comum: uma ida ao banco.
    const rows = db
      .select()
      .from(recipes)
      .where(isNull(recipes.userId))
      .orderBy(asc(recipes.title))
      .then((r) => r);
    const entry = { at: Date.now(), rows };
    libraryCache = entry;
    rows.catch(() => {
      if (libraryCache === entry) libraryCache = null;
    });
  }
  return libraryCache.rows;
}

export async function getRecipes(userId: string): Promise<Recipe[]> {
  const [library, own] = await Promise.all([
    libraryRecipes(),
    db.select().from(recipes).where(eq(recipes.userId, userId)).orderBy(asc(recipes.title)),
  ]);
  return own.length === 0 ? library : [...library, ...own].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
}

export async function getRecipe(userId: string, id: string): Promise<Recipe | null> {
  const [row] = await db
    .select()
    .from(recipes)
    .where(and(eq(recipes.id, id), or(isNull(recipes.userId), eq(recipes.userId, userId))))
    .limit(1);
  return row ?? null;
}

export async function getFavoriteIds(userId: string): Promise<Set<string>> {
  const rows = await db.select({ id: recipeFavorites.recipeId }).from(recipeFavorites).where(eq(recipeFavorites.userId, userId));
  return new Set(rows.map((r) => r.id));
}

/** O que as telas mostram de cada refeição planejada. */
export const mealCols = { id: meals.id, date: meals.date, slot: meals.slot, title: meals.title, recipeId: meals.recipeId, notes: meals.notes, status: meals.status, createdBy: meals.createdBy };
export type MealRow = Pick<Meal, keyof typeof mealCols>;

export async function getMealsBetween(userId: string, start: string, end: string): Promise<MealRow[]> {
  return db
    .select(mealCols)
    .from(meals)
    .where(and(eq(meals.userId, userId), gte(meals.date, start), lte(meals.date, end)))
    .orderBy(asc(meals.date), asc(meals.createdAt));
}

export async function getRecentRecipeIds(userId: string, today: string, days = 4): Promise<string[]> {
  const rows = await db
    .select({ recipeId: meals.recipeId })
    .from(meals)
    .where(and(eq(meals.userId, userId), gte(meals.date, addDays(today, -days)), lte(meals.date, today)));
  return rows.map((r) => r.recipeId).filter((id): id is string => Boolean(id));
}

export async function getShoppingList(userId: string) {
  return db
    .select()
    .from(shoppingItems)
    .where(eq(shoppingItems.userId, userId))
    .orderBy(asc(shoppingItems.checked), asc(shoppingItems.category), asc(shoppingItems.name));
}

export type NutritionKit = {
  recipes: Recipe[];
  recipeLikes: RecipeLike[];
  pantry: Set<string>;
  pantryNames: string[];
  profile: NutritionProfile;
  recent: string[];
  /** Data de referência (rodízio diário das sugestões). */
  today: string;
};

/** Tudo o que o motor de sugestões precisa, em uma ida ao banco. */
export async function getNutritionKit(userId: string, profile: Profile, today: string): Promise<NutritionKit> {
  const [recipeRows, pantryNames, recent] = await Promise.all([getRecipes(userId), getPantryNames(userId), getRecentRecipeIds(userId, today)]);
  return {
    recipes: recipeRows,
    recipeLikes: recipeRows.map(toRecipeLike),
    pantry: pantryKeySet(pantryNames),
    pantryNames,
    profile: nutritionProfile(profile),
    recent,
    today,
  };
}

/**
 * Sugestões para uma refeição. `seed` (a data) faz receitas com pontuação parecida se revezarem
 * de um dia para o outro; sem ela, usa a data de hoje do kit.
 */
export function suggestForSlot(
  kit: NutritionKit,
  slot: MealSlot,
  options: { limit?: number; onlyWithPantry?: boolean; maxPrepMinutes?: number; seed?: string; excludeIds?: string[] } = {},
): RecipeEvaluation[] {
  return suggestRecipes({
    recipes: kit.recipeLikes,
    pantry: kit.pantry,
    profile: kit.profile,
    slot,
    recentRecipeIds: kit.recent,
    limit: options.limit ?? 3,
    onlyWithPantry: options.onlyWithPantry,
    maxPrepMinutes: options.maxPrepMinutes,
    seed: options.seed ?? kit.today,
    excludeIds: options.excludeIds,
  });
}

export function evaluateForUser(kit: NutritionKit, recipe: Recipe): RecipeEvaluation {
  return evaluateRecipe(toRecipeLike(recipe), kit.pantry, kit.profile);
}

export async function getRecipesByIds(userId: string, ids: string[]): Promise<Recipe[]> {
  if (ids.length === 0) return [];
  return db
    .select()
    .from(recipes)
    .where(and(inArray(recipes.id, ids), or(isNull(recipes.userId), eq(recipes.userId, userId))));
}

export async function getUserRecipes(userId: string): Promise<Recipe[]> {
  return db.select().from(recipes).where(eq(recipes.userId, userId)).orderBy(desc(recipes.createdAt));
}

/** Alimentos registrados no diário entre as datas (inclusive), na ordem do registro. */
export async function getFoodEntriesBetween(userId: string, start: string, end: string) {
  return db
    .select()
    .from(foodEntries)
    .where(and(eq(foodEntries.userId, userId), gte(foodEntries.date, start), lte(foodEntries.date, end)))
    .orderBy(asc(foodEntries.date), asc(foodEntries.createdAt));
}
