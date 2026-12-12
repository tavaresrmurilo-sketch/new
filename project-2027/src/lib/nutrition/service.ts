import "server-only";
import { and, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { meals, pantryItems, shoppingItems, type MealSlot, type Profile, type Recipe } from "@/lib/db/schema";
import { getRestDaysBetween, isGymDay } from "@/lib/data/agenda";
import { getMealsBetween, getNutritionKit, getPantry, getRecipe, getRecipesByIds, nutritionProfile, suggestForSlot, toRecipeLike } from "@/lib/data/nutrition";
import { aggregateMissing, evaluateRecipe, pantryKeySet } from "./engine";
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
 * há em casa e variando o cardápio: a mesma receita no máximo 2 vezes no período e nunca em dias
 * seguidos. Nada é sobrescrito. Hoje, ignora horários que já passaram.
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
  const usage = new Map<string, number>();
  for (const m of existing) if (m.recipeId) usage.set(m.recipeId, (usage.get(m.recipeId) ?? 0) + 1);

  const rows: Array<typeof meals.$inferInsert> = [];
  let empty = 0;
  let previousDay = new Set<string>();
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const schedule = daySchedule(profile.mealTimes, isGymDay(profile, date, restDates));
    const sameDay = new Set<string>();
    for (const { slot, minutes } of schedule) {
      if (existing.some((m) => m.date === date && m.slot === slot)) continue;
      if (i === 0 && options.nowMinutes !== undefined && minutes < options.nowMinutes - 30) continue;
      const candidates = suggestForSlot(kit, slot, { limit: 15 });
      // Preferência: variar (até 2 vezes na semana e nunca em dias seguidos). Com poucas opções
      // compatíveis (ex.: dieta vegana com alergias), repetir a do dia anterior é melhor que deixar vazio.
      const pick =
        candidates.find((e) => (usage.get(e.recipe.id) ?? 0) < 2 && !sameDay.has(e.recipe.id) && !previousDay.has(e.recipe.id)) ??
        candidates.find((e) => !sameDay.has(e.recipe.id) && !previousDay.has(e.recipe.id)) ??
        candidates.find((e) => !sameDay.has(e.recipe.id));
      if (!pick) {
        empty++;
        continue;
      }
      usage.set(pick.recipe.id, (usage.get(pick.recipe.id) ?? 0) + 1);
      sameDay.add(pick.recipe.id);
      rows.push({ userId, date, slot, title: pick.recipe.title.slice(0, 120), recipeId: pick.recipe.id, status: "planejada", createdBy: "usuario" });
    }
    previousDay = sameDay;
  }
  if (rows.length > 0) await db.insert(meals).values(rows);
  return { planned: rows.length, empty };
}

/** Move itens comprados (marcados) da lista para a geladeira/armário. */
export async function moveCheckedToPantry(userId: string): Promise<number> {
  const checked = await db.select().from(shoppingItems).where(and(eq(shoppingItems.userId, userId), eq(shoppingItems.checked, true)));
  if (checked.length === 0) return 0;
  await addToPantry(userId, checked.map((c) => c.name));
  await db.delete(shoppingItems).where(and(eq(shoppingItems.userId, userId), inArray(shoppingItems.id, checked.map((c) => c.id))));
  return checked.length;
}
