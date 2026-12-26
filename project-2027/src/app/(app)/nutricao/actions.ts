"use server";

import { and, count, eq, gte } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { countText } from "@/lib/action-quota";
import { trackFeature } from "@/lib/activity";
import { isEnabled } from "@/lib/flags";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { assistantMode } from "@/lib/ai/mode";
import { aiErrorMessage } from "@/lib/ai/errors";
import { validateAiRecipe } from "@/lib/ai/recipe-validation";
import { getActionContext } from "@/lib/context";
import { getPantry, getRecipe } from "@/lib/data/nutrition";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { meals, pantryItems, recipeFavorites, recipes, shoppingItems, type MealSlot, type RecipeIngredient } from "@/lib/db/schema";
import { computeRecipeTags, recipeTraits } from "@/lib/nutrition/engine";
import { categoryForText, normalizeText } from "@/lib/nutrition/ingredients";
import { parseIngredientLine, parseSteps } from "@/lib/nutrition/recipe-parse";
import {
  addRecipeMissingToShopping,
  addToPantry,
  addToShopping,
  autoPlanDays,
  cleanItemName,
  moveCheckedToPantry,
  planMealFor,
  shoppingFromPlan,
  swapPlannedMeal,
  type PantryLocation,
} from "@/lib/nutrition/service";
import { daySchedule, isMealSlot, MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { formToObject, isUuid, splitList, zDate, zOptionalDate, zOptionalText, zUuid } from "@/lib/validation";
import { safeErrorMessage } from "@/lib/safe-log";

const zSlot = z.enum(MEAL_SLOTS as [MealSlot, ...MealSlot[]], { error: "Escolha a refeição." });
const zLocation = z.enum(["geladeira", "despensa", "freezer"]).default("geladeira");

/* -------------------------------- Geladeira -------------------------------- */

export async function addPantryItems(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const names = splitList(String(formData.get("items") ?? ""), 30);
  if (names.length === 0) return fail("Digite pelo menos um alimento.");
  const location = parse(zLocation, formData.get("location") || undefined);
  if (!location.ok) return fail(location.error);
  const added = await addToPantry(user.id, names, location.data as PantryLocation);
  revalidateApp();
  if (added === 0) return done("Esses itens já estavam na lista.");
  return done(added === 1 ? "1 item adicionado." : `${added} itens adicionados.`);
}

export async function addPantryItem(name: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const clean = cleanItemName(String(name ?? ""));
  if (!clean) return fail("Nome inválido.");
  await addToPantry(user.id, [clean]);
  revalidateApp();
  return done();
}

const pantryUpdateSchema = z.object({
  id: zUuid,
  name: z.string().trim().min(1, { error: "Informe o nome." }).max(60),
  quantity: zOptionalText(40),
  location: zLocation,
  expiresOn: zOptionalDate,
});

export async function updatePantryItem(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(pantryUpdateSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const name = cleanItemName(parsed.data.name);
  const normalized = normalizeText(name);
  const [clash] = await db
    .select({ id: pantryItems.id })
    .from(pantryItems)
    .where(and(eq(pantryItems.userId, user.id), eq(pantryItems.normalized, normalized)))
    .limit(1);
  if (clash && clash.id !== parsed.data.id) return fail("Já existe um item com esse nome.");
  const updated = await db
    .update(pantryItems)
    .set({
      name,
      normalized,
      category: categoryForText(name),
      quantity: parsed.data.quantity,
      location: parsed.data.location,
      expiresOn: parsed.data.expiresOn,
      updatedAt: new Date(),
    })
    .where(and(eq(pantryItems.id, parsed.data.id), eq(pantryItems.userId, user.id)))
    .returning({ id: pantryItems.id });
  if (updated.length === 0) return fail("Item não encontrado.");
  revalidateApp();
  return done("Item atualizado.");
}

export async function deletePantryItem(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(pantryItems).where(and(eq(pantryItems.id, parsed.data), eq(pantryItems.userId, user.id)));
  revalidateApp();
  return done();
}

/** Acabou: tira da geladeira e já coloca na lista de compras. */
export async function pantryToShopping(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  const [item] = await db
    .delete(pantryItems)
    .where(and(eq(pantryItems.id, parsed.data), eq(pantryItems.userId, user.id)))
    .returning();
  if (!item) return fail("Item não encontrado.");
  await addToShopping(user.id, [{ name: item.name, category: item.category }]);
  revalidateApp();
  return done(`${item.name} foi para a lista de compras.`);
}

/* ----------------------------- Lista de compras ---------------------------- */

export async function addShoppingItems(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const names = splitList(String(formData.get("items") ?? ""), 30);
  if (names.length === 0) return fail("Digite pelo menos um item.");
  const added = await addToShopping(user.id, names.map((name) => ({ name })));
  revalidateApp();
  if (added === 0) return done("Esses itens já estavam na lista.");
  return done(added === 1 ? "1 item na lista." : `${added} itens na lista.`);
}

export async function toggleShoppingItem(id: string, checked: boolean): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db
    .update(shoppingItems)
    .set({ checked: Boolean(checked) })
    .where(and(eq(shoppingItems.id, parsed.data), eq(shoppingItems.userId, user.id)));
  revalidateApp();
  return done();
}

export async function deleteShoppingItem(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(shoppingItems).where(and(eq(shoppingItems.id, parsed.data), eq(shoppingItems.userId, user.id)));
  revalidateApp();
  return done();
}

export async function clearCheckedShopping(): Promise<ActionResult> {
  const { user } = await getActionContext();
  await db.delete(shoppingItems).where(and(eq(shoppingItems.userId, user.id), eq(shoppingItems.checked, true)));
  revalidateApp();
  return done("Itens marcados removidos.");
}

export async function boughtToPantry(): Promise<ActionResult> {
  const { user } = await getActionContext();
  const moved = await moveCheckedToPantry(user.id);
  revalidateApp();
  if (moved === 0) return fail("Marque os itens que você comprou.");
  return done(moved === 1 ? "1 item foi para a geladeira." : `${moved} itens foram para a geladeira e o armário.`);
}

export async function generateShoppingFromPlan(): Promise<ActionResult> {
  const { user, profile, today } = await getActionContext();
  const result = await shoppingFromPlan(user.id, profile, today);
  revalidateApp();
  if (result.recipes === 0) return fail("Nenhuma refeição com receita planejada nos próximos 7 dias.");
  if (result.added === 0) return done("Você já tem tudo para as refeições planejadas.");
  return done(`${result.added} ${result.added === 1 ? "item adicionado" : "itens adicionados"} para ${result.recipes} ${result.recipes === 1 ? "receita" : "receitas"}.`);
}

/**
 * Planeja automaticamente os próximos 7 dias (só preenche horários vazios) e, se pedido,
 * já monta a lista de compras com o que falta em casa.
 */
export async function planWeek(withShopping = false): Promise<ActionResult> {
  const { user, profile, today, now } = await getActionContext();
  const result = await autoPlanDays(user.id, profile, today, { days: 7, nowMinutes: now.minutes });
  let shoppingNote = "";
  if (withShopping === true && result.planned > 0) {
    const shopping = await shoppingFromPlan(user.id, profile, today);
    shoppingNote =
      shopping.added === 0 ? " Você já tem tudo em casa." : ` ${shopping.added} ${shopping.added === 1 ? "item foi" : "itens foram"} para a lista de compras.`;
  }
  await trackFeature(user.id, "plano_semana");
  revalidateApp();
  if (result.planned === 0 && result.empty === 0) return done("A semana já está toda planejada.");
  if (result.planned === 0) {
    return fail("Não encontramos receitas compatíveis com suas preferências e restrições. Cadastre uma receita sua ou revise as preferências em Ajustes.");
  }
  const emptyNote = result.empty > 0 ? ` ${result.empty} ${result.empty === 1 ? "horário ficou" : "horários ficaram"} sem sugestão.` : "";
  return done(`${result.planned} ${result.planned === 1 ? "refeição planejada" : "refeições planejadas"} para os próximos 7 dias.${emptyNote}${shoppingNote}`);
}

/** Planejamento do mês: preenche os horários vazios dos próximos 28 dias, com as mesmas regras da semana. */
export async function planMonth(): Promise<ActionResult> {
  const { user, profile, today, now } = await getActionContext();
  const result = await autoPlanDays(user.id, profile, today, { days: 28, nowMinutes: now.minutes });
  await trackFeature(user.id, "plano_mes");
  revalidateApp();
  if (result.planned === 0 && result.empty === 0) return done("As próximas 4 semanas já estão planejadas.");
  if (result.planned === 0) {
    return fail("Não encontramos receitas compatíveis com suas preferências e restrições. Cadastre uma receita sua ou revise as preferências em Ajustes.");
  }
  const emptyNote = result.empty > 0 ? ` ${result.empty} ${result.empty === 1 ? "horário ficou" : "horários ficaram"} sem sugestão.` : "";
  return done(`${result.planned} ${result.planned === 1 ? "refeição planejada" : "refeições planejadas"} para as próximas 4 semanas.${emptyNote}`);
}

/**
 * "Terminei de cozinhar": registra a receita como refeita hoje, no horário de refeição mais próximo
 * em que ela combina. As mesmas proteções de alergia e padrão alimentar do planejamento valem aqui.
 */
export async function cookedRecipe(recipeId: string): Promise<ActionResult> {
  const { user, profile, today, now } = await getActionContext();
  if (!isUuid(recipeId)) return fail("Receita não encontrada.");
  const recipe = await getRecipe(user.id, recipeId);
  if (!recipe) return fail("Receita não encontrada.");
  const schedule = daySchedule(profile.mealTimes, true);
  const recipeSlots = recipe.slots.filter(isMealSlot) as MealSlot[];
  const candidates = schedule.filter((s) => recipeSlots.length === 0 || recipeSlots.includes(s.slot));
  const closest = [...(candidates.length ? candidates : schedule)].sort((a, b) => Math.abs(a.minutes - now.minutes) - Math.abs(b.minutes - now.minutes))[0];
  const result = await planMealFor(user.id, profile, { date: today, slot: closest?.slot ?? "almoco", recipeId: recipe.id, status: "feita" });
  if (!result.ok) return fail(result.error);
  await trackFeature(user.id, "refeicao");
  revalidateApp();
  return done(`${recipe.title} registrado como ${SLOT_LABEL[closest?.slot ?? "almoco"].toLowerCase()} de hoje.`);
}

/** Conta quando a pessoa compartilha a lista (o texto sai só do aparelho dela). */
export async function trackShoppingShare(): Promise<ActionResult> {
  const { user } = await getActionContext();
  await trackFeature(user.id, "lista_compartilhada");
  return done();
}

export async function addMissingToShopping(recipeId: string): Promise<ActionResult> {
  const { user, profile } = await getActionContext();
  const parsed = parse(zUuid, recipeId);
  if (!parsed.ok) return fail(parsed.error);
  const result = await addRecipeMissingToShopping(user.id, profile, parsed.data);
  if (!result.ok) return fail(result.error);
  revalidateApp();
  if (result.added === 0) return done("Nada a comprar: os itens já estão na lista ou em casa.");
  return done(result.added === 1 ? "1 item na lista de compras." : `${result.added} itens na lista de compras.`);
}

/* -------------------------------- Refeições -------------------------------- */

const planSchema = z.object({
  date: zDate,
  slot: zSlot,
  recipeId: z.union([zUuid, z.literal("")]).optional(),
  title: zOptionalText(120),
  notes: zOptionalText(500),
  status: z.enum(["planejada", "feita"]).default("planejada"),
});

export async function planMeal(formData: FormData): Promise<ActionResult> {
  const { user, profile, today } = await getActionContext();
  const parsed = parse(planSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const { date } = parsed.data;
  if (date < addDays(today, -30) || date > addDays(today, 60)) return fail("Escolha uma data entre 30 dias atrás e 60 dias à frente.");
  const result = await planMealFor(user.id, profile, {
    date,
    slot: parsed.data.slot,
    recipeId: parsed.data.recipeId || null,
    title: parsed.data.title,
    notes: parsed.data.notes,
    status: parsed.data.status,
  });
  if (!result.ok) return fail(result.error);
  await trackFeature(user.id, "refeicao");
  revalidateApp();
  return done(parsed.data.status === "feita" ? "Refeição registrada." : "Refeição planejada.");
}

export async function setMealStatus(id: string, status: "planejada" | "feita" | "pulada"): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(z.object({ id: zUuid, status: z.enum(["planejada", "feita", "pulada"]) }), { id, status });
  if (!parsed.ok) return fail(parsed.error);
  await db
    .update(meals)
    .set({ status: parsed.data.status })
    .where(and(eq(meals.id, parsed.data.id), eq(meals.userId, user.id)));
  revalidateApp();
  return done();
}

/** Troca a receita de uma refeição planejada (pela escolhida ou pela próxima opção da lista). */
export async function swapMeal(mealId: string, recipeId?: string): Promise<ActionResult> {
  const { user, profile } = await getActionContext();
  const parsed = parse(z.object({ mealId: zUuid, recipeId: zUuid.optional() }), { mealId, recipeId });
  if (!parsed.ok) return fail(parsed.error);
  const result = await swapPlannedMeal(user.id, profile, parsed.data.mealId, parsed.data.recipeId);
  if (!result.ok) return fail(result.error);
  revalidateApp();
  return done(`Trocada por ${result.title}.`);
}

export async function deleteMeal(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(meals).where(and(eq(meals.id, parsed.data), eq(meals.userId, user.id)));
  revalidateApp();
  return done();
}

/* --------------------------------- Receitas -------------------------------- */

export async function toggleFavorite(recipeId: string, favorite: boolean): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, recipeId);
  if (!parsed.ok) return fail(parsed.error);
  if (favorite) {
    // Só receitas que a pessoa enxerga: da biblioteca ou criadas por ela.
    if (!(await getRecipe(user.id, parsed.data))) return fail("Receita não encontrada.");
    await db.insert(recipeFavorites).values({ userId: user.id, recipeId: parsed.data }).onConflictDoNothing();
  } else await db.delete(recipeFavorites).where(and(eq(recipeFavorites.userId, user.id), eq(recipeFavorites.recipeId, parsed.data)));
  revalidateApp();
  return done();
}

const recipeSchema = z.object({
  title: z.string().trim().min(3, { error: "Dê um nome à receita." }).max(80),
  description: zOptionalText(300),
  slots: z.array(zSlot).min(1, { error: "Escolha pelo menos uma refeição." }).max(MEAL_SLOTS.length),
  prepMinutes: z.coerce.number().int().min(1, { error: "Tempo de preparo inválido." }).max(240, { error: "Tempo máximo: 240 min." }),
  servings: z.coerce.number().int().min(1).max(12).default(1),
  ingredients: z.string().trim().min(2, { error: "Liste os ingredientes." }).max(3000),
  steps: z.string().trim().min(2, { error: "Descreva o modo de preparo." }).max(5000),
  tips: zOptionalText(500),
});

export async function createRecipe(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(recipeSchema, formToObject(formData, ["slots"]));
  if (!parsed.ok) return fail(parsed.error);
  const ingredients = parsed.data.ingredients
    .split("\n")
    .map(parseIngredientLine)
    .filter((i): i is RecipeIngredient => i !== null)
    .slice(0, 30);
  const steps = parseSteps(parsed.data.steps);
  if (ingredients.length === 0) return fail("Liste pelo menos um ingrediente.");
  if (steps.length === 0) return fail("Descreva pelo menos um passo.");
  await countText(user.id, parsed.data.ingredients, parsed.data.steps);
  const base = { ingredients, prepMinutes: parsed.data.prepMinutes };
  const [row] = await db
    .insert(recipes)
    .values({
      userId: user.id,
      title: parsed.data.title,
      description: parsed.data.description ?? "",
      slots: parsed.data.slots,
      prepMinutes: parsed.data.prepMinutes,
      servings: parsed.data.servings,
      ingredients,
      steps,
      substitutions: [],
      tags: computeRecipeTags(base),
      allergens: recipeTraits(base).allergens,
      tips: parsed.data.tips ?? "",
      source: "usuario",
    })
    .returning({ id: recipes.id });
  await trackFeature(user.id, "receita");
  revalidateApp();
  redirect(`/nutricao/receitas/${row.id}`);
}

export async function deleteRecipe(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  const deleted = await db
    .delete(recipes)
    .where(and(eq(recipes.id, parsed.data), eq(recipes.userId, user.id)))
    .returning({ id: recipes.id });
  if (deleted.length === 0) return fail("Só é possível excluir receitas criadas por você.");
  revalidateApp();
  redirect("/nutricao/receitas");
}

/** Planeja direto uma receita sugerida (botão "Planejar" nas sugestões). */
export async function planRecipeQuick(date: string, slot: string, recipeId: string): Promise<ActionResult> {
  const { user, profile, today } = await getActionContext();
  const parsed = parse(z.object({ date: zDate, slot: zSlot, recipeId: zUuid }), { date, slot, recipeId });
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.date < addDays(today, -30) || parsed.data.date > addDays(today, 60)) return fail("Data fora do período permitido.");
  const result = await planMealFor(user.id, profile, parsed.data);
  if (!result.ok) return fail(result.error);
  revalidateApp();
  return done(`${result.title} planejado.`);
}

/* ------------------------------ Receitas com IA ----------------------------- */

const aiRecipeSchema = z.object({
  slot: z.union([zSlot, z.literal("")]).optional(),
  maxMinutes: z.union([z.literal(""), z.coerce.number().int().min(5).max(120)]).optional(),
  request: zOptionalText(200),
});

export async function generateAiRecipes(formData: FormData): Promise<ActionResult<{ recipes: Array<{ id: string; title: string }>; rejected: number }>> {
  const { user, profile, age } = await getActionContext();
  if (!(await isEnabled("receitas_ia"))) return fail("As receitas com IA estão temporariamente desativadas.");
  if ((await assistantMode(profile, age)).mode !== "ia") return fail("A IA não está disponível. Veja Ajustes › Assistente.");
  const parsed = parse(aiRecipeSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const [recent] = await db
    .select({ total: count() })
    .from(recipes)
    .where(and(eq(recipes.userId, user.id), eq(recipes.source, "ia"), gte(recipes.createdAt, new Date(Date.now() - 3_600_000))));
  if ((recent?.total ?? 0) >= 15) return fail("Você já gerou muitas receitas na última hora. Tente mais tarde.");

  const useHome = formData.get("useHome") === "on";
  const pantry = useHome ? (await getPantry(user.id)).map((p) => p.name) : [];
  let drafts;
  try {
    const { generateRecipeDrafts } = await import("@/lib/ai/nutrition");
    drafts = await generateRecipeDrafts(profile, {
      slot: parsed.data.slot ? parsed.data.slot : null,
      maxMinutes: typeof parsed.data.maxMinutes === "number" ? parsed.data.maxMinutes : null,
      request: parsed.data.request ?? null,
      pantry,
      count: 3,
    });
  } catch (err) {
    console.error("[receitas-ia]", safeErrorMessage(err));
    return fail(aiErrorMessage(err, "Não foi possível gerar receitas agora."));
  }

  const nutrition = { allergies: profile.allergies, dietaryPattern: profile.dietaryPattern, dislikes: profile.dislikes, likes: profile.likes };
  const saved: Array<{ id: string; title: string }> = [];
  let rejected = 0;
  for (const draft of drafts.slice(0, 5)) {
    const result = validateAiRecipe(draft, nutrition);
    if (!result.ok) {
      rejected += 1;
      console.warn("[receitas-ia] receita descartada:", result.reason);
      continue;
    }
    const r = result.recipe;
    const [row] = await db
      .insert(recipes)
      .values({ userId: user.id, title: r.title, description: r.description, slots: r.slots, prepMinutes: r.prepMinutes, servings: r.servings, ingredients: r.ingredients, steps: r.steps, substitutions: r.substitutions, tags: r.tags, allergens: r.allergens, tips: r.tips, source: "ia" })
      .returning({ id: recipes.id, title: recipes.title });
    saved.push(row);
  }
  if (saved.length === 0) return fail("As receitas geradas não passaram na verificação de alergias e padrão alimentar. Tente outro pedido.");
  await trackFeature(user.id, "receitas_ia");
  revalidateApp();
  const message = `${saved.length} ${saved.length === 1 ? "receita criada" : "receitas criadas"}${rejected ? ` (${rejected} descartada${rejected > 1 ? "s" : ""} pela verificação de segurança)` : ""}.`;
  return done(message, { recipes: saved, rejected });
}
