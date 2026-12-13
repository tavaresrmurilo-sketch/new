import "server-only";
import { and, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { meals, pantryItems, shoppingItems, type MealSlot, type Profile, type Recipe } from "@/lib/db/schema";
import { getRestDaysBetween, isGymDay } from "@/lib/data/agenda";
import { getMealsBetween, getNutritionKit, getPantry, getRecipe, getRecipesByIds, nutritionProfile, suggestForSlot, toRecipeLike, type NutritionKit } from "@/lib/data/nutrition";
import { aggregateMissing, evaluateRecipe, pantryKeySet, type RecipeEvaluation } from "./engine";
import { WeekVariety } from "./variety";
import { categoryForText, ingredientInfo, normalizeText, type PantryCategory } from "./ingredients";
import { daySchedule, SLOT_LABEL } from "./slots";

/**
 * Operações de alimentação usadas pelas telas e pelas ações confirmadas do assistente.
 * Todas validam a posse dos dados pelo userId recebido.
 */

export type PantryLocation = "geladeira" | "despensa" | "freezer";

export const PANTRY_LOCATION_LABEL: Record<PantryLocation, string> = {
  geladeira: "Geladeira",
  despensa: "Armário",
  freezer: "Freezer",
};

function defaultLocation(category: PantryCategory): PantryLocation {
  if (category === "congelados") return "freezer";
  if (category === "proteinas" || category === "laticinios" || category === "hortifruti") return "geladeira";
  return "despensa";
}

/** Nome legível: primeira letra maiúscula, espaços normalizados. */
export function cleanItemName(name: string): string {
  const trimmed = name.replace(/\s+/g, " ").trim().slice(0, 60);
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/** Adiciona itens à geladeira/armário; ignora os que já existem. Retorna quantos entraram. */
export async function addToPantry(userId: string, names: string[], location?: PantryLocation): Promise<number> {
  const rows = new Map<string, typeof pantryItems.$inferInsert>();
  for (const raw of names) {
    const name = cleanItemName(raw);
    const normalized = normalizeText(name);
    if (!normalized || rows.has(normalized)) continue;
    const category = categoryForText(name);
    rows.set(normalized, { userId, name, normalized, category, location: location ?? defaultLocation(category) });
  }
  if (rows.size === 0) return 0;
  const inserted = await db.insert(pantryItems).values([...rows.values()]).onConflictDoNothing().returning({ id: pantryItems.id });
  return inserted.length;
}

export type ShoppingInput = { name: string; quantity?: string | null; sourceRecipeId?: string | null; sourceLabel?: string | null; category?: string };

/** Adiciona itens à lista de compras sem duplicar. Retorna quantos entraram. */
export async function addToShopping(userId: string, items: ShoppingInput[]): Promise<number> {
  const rows = new Map<string, typeof shoppingItems.$inferInsert>();
  for (const item of items) {
    const name = cleanItemName(item.name);
    const normalized = normalizeText(name);
    if (!normalized || rows.has(normalized)) continue;
    rows.set(normalized, {
      userId,
      name,
      normalized,
      quantity: item.quantity?.slice(0, 40) || null,
      category: item.category ?? categoryForText(name),
      sourceRecipeId: item.sourceRecipeId ?? null,
      sourceLabel: item.sourceLabel?.slice(0, 120) ?? null,
    });
  }
  if (rows.size === 0) return 0;
  const inserted = await db.insert(shoppingItems).values([...rows.values()]).onConflictDoNothing().returning({ id: shoppingItems.id });
  return inserted.length;
}

/** Ingredientes que faltam para uma receita, considerando a geladeira atual. */
export async function missingForRecipe(userId: string, profile: Profile, recipe: Recipe) {
  const pantry = await getPantry(userId);
  return evaluateRecipe(toRecipeLike(recipe), pantryKeySet(pantry.map((p) => p.name)), nutritionProfile(profile));
}

export async function addRecipeMissingToShopping(userId: string, profile: Profile, recipeId: string): Promise<{ ok: true; added: number } | { ok: false; error: string }> {
  const recipe = await getRecipe(userId, recipeId);
  if (!recipe) return { ok: false, error: "Receita não encontrada." };
  const evaluation = await missingForRecipe(userId, profile, recipe);
  const added = await addToShopping(
    userId,
    evaluation.missing.map((m) => ({ name: m.name, category: ingredientInfo(m.key)?.category, sourceRecipeId: recipe.id, sourceLabel: recipe.title })),
  );
  return { ok: true, added };
}

/** Gera a lista com o que falta para as refeições planejadas nos próximos dias. */
export async function shoppingFromPlan(userId: string, profile: Profile, today: string, days = 7): Promise<{ added: number; recipes: number }> {
  const planned = await db
    .select({ recipeId: meals.recipeId })
    .from(meals)
    .where(and(eq(meals.userId, userId), gte(meals.date, today), lte(meals.date, addDays(today, days - 1)), eq(meals.status, "planejada"), isNotNull(meals.recipeId)));
  const ids = [...new Set(planned.map((p) => p.recipeId).filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return { added: 0, recipes: 0 };
  const [recipeRows, pantry] = await Promise.all([getRecipesByIds(userId, ids), getPantry(userId)]);
  const pantrySet = pantryKeySet(pantry.map((p) => p.name));
  const evaluations = recipeRows.map((r) => evaluateRecipe(toRecipeLike(r), pantrySet, nutritionProfile(profile)));
  const missing = aggregateMissing(evaluations);
  const added = await addToShopping(
    userId,
    missing.map((m) => ({ name: m.name, category: ingredientInfo(m.key)?.category, sourceLabel: m.recipes.join(", ") })),
  );
  return { added, recipes: recipeRows.length };
}

export type PlanMealInput = {
  date: string;
  slot: MealSlot;
  recipeId?: string | null;
  title?: string | null;
  notes?: string | null;
  status?: "planejada" | "feita";
  createdBy?: "usuario" | "assistente";
};

/**
 * Planeja (ou registra) uma refeição. Receitas com alérgenos cadastrados ou fora do padrão
 * alimentar são recusadas.
 */
export async function planMealFor(userId: string, profile: Profile, input: PlanMealInput): Promise<{ ok: true; id: string; title: string } | { ok: false; error: string }> {
  let title = input.title?.trim() ?? "";
  let recipeId: string | null = null;
  if (input.recipeId) {
    const recipe = await getRecipe(userId, input.recipeId);
    if (!recipe) return { ok: false, error: "Receita não encontrada." };
    const evaluation = evaluateRecipe(toRecipeLike(recipe), new Set(), nutritionProfile(profile));
    if (!evaluation.allowed) return { ok: false, error: `${recipe.title}: ${evaluation.blockedReasons.join("; ")}.` };
    title = recipe.title;
    recipeId = recipe.id;
  }
  if (!title) return { ok: false, error: `Informe o que vai comer no ${SLOT_LABEL[input.slot].toLowerCase()}.` };
  const [row] = await db
    .insert(meals)
    .values({
      userId,
      date: input.date,
      slot: input.slot,
      title: title.slice(0, 120),
      recipeId,
      notes: input.notes?.slice(0, 500) || null,
      status: input.status ?? "planejada",
      createdBy: input.createdBy ?? "usuario",
    })
    .returning({ id: meals.id });
  return { ok: true, id: row.id, title };
}

/**
 * Planejamento automático: preenche os horários de refeição ainda vazios dos próximos dias com
 * receitas compatíveis (alergias, padrão alimentar, preferências e objetivos), priorizando o que
 * há em casa e variando o cardápio: cada receita uma vez por semana e no máximo 2 pratos da mesma
 * família (cuscuz, tapioca, sopa...), nunca a mesma família em dias seguidos. Só com poucas opções
 * compatíveis (dietas restritas por alergia) essas regras se afrouxam, em vez de deixar vazio.
 * Nada é sobrescrito. Hoje, ignora horários que já passaram.
 */
export async function autoPlanDays(
  userId: string,
  profile: Profile,
  start: string,
  options: { days?: number; nowMinutes?: number } = {},
): Promise<{ planned: number; empty: number }> {
  const days = options.days ?? 7;
  const end = addDays(start, days - 1);
  const [kit, existing, rests] = await Promise.all([
    getNutritionKit(userId, profile, start),
    getMealsBetween(userId, start, end),
    getRestDaysBetween(userId, start, end),
  ]);
  const restDates = new Set(rests.map((r) => r.date));
  const plan = new WeekVariety();
  for (const m of existing) {
    const recipe = m.recipeId ? kit.recipeLikes.find((r) => r.id === m.recipeId) : undefined;
    if (recipe) plan.add(recipe, m.date);
  }

  const rows: Array<typeof meals.$inferInsert> = [];
  let empty = 0;
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const schedule = daySchedule(profile.mealTimes, isGymDay(profile, date, restDates));
    for (const { slot, minutes } of schedule) {
      if (existing.some((m) => m.date === date && m.slot === slot)) continue;
      if (i === 0 && options.nowMinutes !== undefined && minutes < options.nowMinutes - 30) continue;
      const pick = plan.pick(suggestForSlot(kit, slot, { limit: 40, seed: date }), date);
      if (!pick) {
        empty++;
        continue;
      }
      plan.add(pick.recipe, date);
      rows.push({ userId, date, slot, title: pick.recipe.title.slice(0, 120), recipeId: pick.recipe.id, status: "planejada", createdBy: "usuario" });
    }
  }
  if (rows.length > 0) await db.insert(meals).values(rows);
  return { planned: rows.length, empty };
}

type MealRef = { id: string; date: string; slot: string; recipeId: string | null };

/**
 * Alternativas para trocar uma refeição planejada: mesma refeição, em ordem de preferência pelas
 * regras de variedade da semana (sem repetir prato nem a mesma família em dias seguidos) e, como
 * todas as sugestões, respeitando alergias, padrão alimentar e o que a pessoa não gosta.
 * A ordem não depende da receita atual, então "outra opção" percorre a lista sem voltar atrás.
 */
export function swapOptions(
  kit: NutritionKit,
  weekMeals: MealRef[],
  meal: MealRef,
  options: { limit?: number; includeCurrent?: boolean } = {},
): RecipeEvaluation[] {
  const plan = new WeekVariety();
  for (const m of weekMeals) {
    if (m.id === meal.id || !m.recipeId) continue;
    const recipe = kit.recipeLikes.find((r) => r.id === m.recipeId);
    if (recipe) plan.add(recipe, m.date);
  }
  const pool = suggestForSlot(kit, meal.slot as MealSlot, {
    limit: 40,
    seed: `${meal.date}|troca`,
    excludeIds: options.includeCurrent || !meal.recipeId ? [] : [meal.recipeId],
  });
  const ordered: RecipeEvaluation[] = [];
  while (ordered.length < (options.limit ?? 4) && pool.length > 0) {
    const next = plan.pick(pool, meal.date);
    if (!next) break;
    ordered.push(next);
    pool.splice(pool.indexOf(next), 1);
  }
  return ordered;
}

/**
 * Troca a receita de uma refeição ainda planejada: pela receita escolhida (validada contra alergias e
 * padrão alimentar, como no planejamento) ou, sem escolha, pela próxima opção da lista de alternativas.
 */
export async function swapPlannedMeal(
  userId: string,
  profile: Profile,
  mealId: string,
  recipeId?: string | null,
): Promise<{ ok: true; title: string } | { ok: false; error: string }> {
  const [meal] = await db.select().from(meals).where(and(eq(meals.id, mealId), eq(meals.userId, userId))).limit(1);
  if (!meal) return { ok: false, error: "Refeição não encontrada." };
  if (meal.status !== "planejada") return { ok: false, error: "Só dá para trocar uma refeição que ainda não foi feita." };

  let chosen: { id: string; title: string };
  if (recipeId) {
    if (recipeId === meal.recipeId) return { ok: false, error: "Essa já é a receita planejada." };
    const recipe = await getRecipe(userId, recipeId);
    if (!recipe) return { ok: false, error: "Receita não encontrada." };
    const evaluation = evaluateRecipe(toRecipeLike(recipe), new Set(), nutritionProfile(profile));
    if (!evaluation.allowed) return { ok: false, error: `${recipe.title}: ${evaluation.blockedReasons.join("; ")}.` };
    chosen = recipe;
  } else {
    const [kit, week] = await Promise.all([getNutritionKit(userId, profile, meal.date), getMealsBetween(userId, addDays(meal.date, -3), addDays(meal.date, 3))]);
    // "Outra opção": a próxima da lista depois da receita atual (em rodízio), sem voltar atrás.
    const ordered = swapOptions(kit, week, meal, { limit: 40, includeCurrent: true });
    const at = ordered.findIndex((e) => e.recipe.id === meal.recipeId);
    const next = ordered.length === 0 ? undefined : ordered[(at + 1) % ordered.length];
    if (!next || next.recipe.id === meal.recipeId) return { ok: false, error: "Não encontrei outra receita compatível para essa refeição." };
    chosen = next.recipe;
  }

  await db
    .update(meals)
    .set({ recipeId: chosen.id, title: chosen.title.slice(0, 120), createdBy: "usuario" })
    .where(and(eq(meals.id, meal.id), eq(meals.userId, userId), eq(meals.status, "planejada")));
  return { ok: true, title: chosen.title };
}

/** Move itens comprados (marcados) da lista para a geladeira/armário. */
export async function moveCheckedToPantry(userId: string): Promise<number> {
  const checked = await db.select().from(shoppingItems).where(and(eq(shoppingItems.userId, userId), eq(shoppingItems.checked, true)));
  if (checked.length === 0) return 0;
  await addToPantry(userId, checked.map((c) => c.name));
  await db.delete(shoppingItems).where(and(eq(shoppingItems.userId, userId), inArray(shoppingItems.id, checked.map((c) => c.id))));
  return checked.length;
}
