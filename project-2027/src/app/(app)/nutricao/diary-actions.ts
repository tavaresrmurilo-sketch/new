"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { trackFeature } from "@/lib/activity";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { aiErrorMessage } from "@/lib/ai/errors";
import { takeSlot } from "@/lib/auth/rate-limit";
import { getActionContext, getContext } from "@/lib/context";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { foodEntries, foodProducts, type MealSlot } from "@/lib/db/schema";
import { isEnabled } from "@/lib/flags";
import { lookupProduct } from "@/lib/nutrition/barcode";
import { getFood, scaleNutrients, searchFoods, type Nutrients } from "@/lib/nutrition/foods";
import { cleanBarcode, type Product } from "@/lib/nutrition/off";
import { photoBlocker } from "@/lib/nutrition/photo-access";
import { MEAL_SLOTS } from "@/lib/nutrition/slots";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { safeErrorMessage } from "@/lib/safe-log";
import { formToObject, isUuid, zDate } from "@/lib/validation";

/**
 * Diário alimentar: alimentos da TACO, produtos pelo código de barras (Open Food Facts), estimativa
 * por foto (só com IA configurada, para maiores de 18 com consentimento) e registro manual. Os
 * valores são calculados na hora do registro e mostrados como aproximados. Para menores de 18 anos
 * (ou idade não informada) o app não mostra calorias nem totais: só os alimentos e a variedade.
 */

const zSlot = z.enum(MEAL_SLOTS as [MealSlot, ...MealSlot[]], { error: "Escolha a refeição." });
const zGrams = z.coerce.number({ error: "Informe a quantidade." }).positive({ error: "Informe a quantidade." }).max(3000, { error: "Quantidade grande demais." });

/** O diário vale para hoje e os 30 dias anteriores (o planejamento futuro fica nas refeições). */
async function diaryContext(date: string) {
  const ctx = await getActionContext();
  if (date > ctx.today || date < addDays(ctx.today, -30)) return { ctx, error: "Registre alimentos de hoje ou dos últimos 30 dias." };
  return { ctx, error: null };
}

/** Valores numéricos para o banco: traço conta como 0; sem dado continua sem dado. */
function stored(n: Nutrients) {
  const v = (x: Nutrients[keyof Nutrients]) => (x === "Tr" ? 0 : x);
  return { kcal: v(n.kcal), proteinG: v(n.proteinG), carbsG: v(n.carbsG), fatG: v(n.fatG), fiberG: v(n.fiberG), sodiumMg: v(n.sodiumMg) };
}

const fmtGrams = (g: number) => `${g.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} g`;

/* --------------------------------- Busca --------------------------------- */

export type FoodSearchItem = {
  tacoId: number;
  name: string;
  category: string;
  /** kcal por 100 g — omitido para menores de 18 anos. */
  kcal: number | null | "Tr" | undefined;
  per100: Nutrients | null;
  measures: Array<{ label: string; grams: number }>;
};

export async function searchFoodsAction(query: string): Promise<FoodSearchItem[]> {
  const { age } = await getContext();
  if (typeof query !== "string" || query.trim().length < 2) return [];
  const minor = isMinorOrUnknown(age);
  return searchFoods(query.slice(0, 60), 20).map((f) => ({
    tacoId: f.tacoId,
    name: f.name,
    category: f.category,
    kcal: minor ? undefined : f.per100.kcal,
    per100: minor ? null : f.per100,
    measures: f.measures,
  }));
}

/* ------------------------------ TACO (tabela) ----------------------------- */

const tacoSchema = z.object({
  date: zDate,
  slot: zSlot,
  tacoId: z.coerce.number().int().positive(),
  measure: z.string().optional().default(""),
  quantity: z.coerce.number().positive().max(50).optional().default(1),
  grams: z.string().optional().default(""),
});

export async function addTacoEntry(formData: FormData): Promise<ActionResult> {
  const parsed = parse(tacoSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const { ctx, error } = await diaryContext(parsed.data.date);
  if (error) return fail(error);
  const food = getFood(parsed.data.tacoId);
  if (!food) return fail("Alimento não encontrado.");
  let grams: number;
  let portion: string;
  if (parsed.data.measure) {
    const m = food.measures.find((x) => x.label === parsed.data.measure);
    if (!m) return fail("Escolha uma medida da lista.");
    grams = Math.round(m.grams * parsed.data.quantity * 10) / 10;
    const q = parsed.data.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    portion = `${q} × ${m.label} (${fmtGrams(grams)})`;
  } else {
    const g = parse(zGrams, parsed.data.grams);
    if (!g.ok) return fail(g.error);
    grams = Math.round(g.data * 10) / 10;
    portion = fmtGrams(grams);
  }
  if (grams > 3000) return fail("Quantidade grande demais.");
  await db.insert(foodEntries).values({
    userId: ctx.user.id,
    date: parsed.data.date,
    slot: parsed.data.slot,
    source: "taco",
    foodRef: String(food.tacoId),
    name: food.name,
    quantityG: grams,
    portionLabel: portion,
    ...stored(scaleNutrients(food.per100, grams)),
  });
  await trackFeature(ctx.user.id, "diario_alimentar");
  revalidateApp();
  return done(`${food.name} registrado.`);
}

/* --------------------------- Código de barras ---------------------------- */

export type BarcodeLookup = { ok: true; product: Product; showNutrients: boolean } | { ok: false; error: string };

export async function lookupBarcodeAction(raw: string): Promise<BarcodeLookup> {
  const { user, age } = await getActionContext();
  if (!(await isEnabled("codigo_barras"))) return { ok: false, error: "A consulta por código de barras está desativada no momento." };
  const code = cleanBarcode(typeof raw === "string" ? raw : "");
  if (!(await takeSlot(`barcode:${user.id}`, 60, 60))) return { ok: false, error: "Muitas consultas seguidas. Tente de novo em alguns minutos." };
  const result = await lookupProduct(code);
  switch (result.status) {
    case "found":
      return { ok: true, product: result.product, showNutrients: !isMinorOrUnknown(age) };
    case "invalid":
      return { ok: false, error: "Código de barras inválido. Confira os números." };
    case "not_found":
      return { ok: false, error: "Produto não encontrado no Open Food Facts. Registre pelo nome ou manualmente." };
    default:
      return { ok: false, error: "Não foi possível consultar o produto agora. Tente de novo ou registre manualmente." };
  }
}

const productSchema = z.object({ date: zDate, slot: zSlot, barcode: z.string().regex(/^\d{8,14}$/, { error: "Código inválido." }), grams: zGrams });

export async function addProductEntry(formData: FormData): Promise<ActionResult> {
  const parsed = parse(productSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const { ctx, error } = await diaryContext(parsed.data.date);
  if (error) return fail(error);
  // Só produtos já consultados (e encontrados): os valores vêm do cache, nunca do navegador.
  const [product] = await db.select().from(foodProducts).where(and(eq(foodProducts.barcode, parsed.data.barcode), eq(foodProducts.found, true))).limit(1);
  if (!product) return fail("Consulte o código de barras antes de registrar.");
  const grams = Math.round(parsed.data.grams * 10) / 10;
  const empty: Nutrients = { kcal: null, proteinG: null, carbsG: null, fatG: null, fiberG: null, calciumMg: null, ironMg: null, sodiumMg: null };
  const per100: Nutrients = { ...empty, ...((product.per100 ?? {}) as Partial<Nutrients>) };
  await db.insert(foodEntries).values({
    userId: ctx.user.id,
    date: parsed.data.date,
    slot: parsed.data.slot,
    source: "rotulo",
    foodRef: product.barcode,
    name: product.name ?? "Produto",
    brand: product.brand,
    quantityG: grams,
    portionLabel: fmtGrams(grams),
    ...stored(scaleNutrients(per100, grams)),
  });
  await trackFeature(ctx.user.id, "diario_alimentar");
  revalidateApp();
  return done(`${product.name ?? "Produto"} registrado.`);
}

/* --------------------------------- Manual -------------------------------- */

const manualSchema = z.object({
  date: zDate,
  slot: zSlot,
  name: z.string().trim().min(2, { error: "Informe o alimento." }).max(80),
  grams: z.string().optional().default(""),
  kcal: z.string().optional().default(""),
});

export async function addManualEntry(formData: FormData): Promise<ActionResult> {
  const parsed = parse(manualSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const { ctx, error } = await diaryContext(parsed.data.date);
  if (error) return fail(error);
  let grams: number | null = null;
  if (parsed.data.grams) {
    const g = parse(zGrams, parsed.data.grams);
    if (!g.ok) return fail(g.error);
    grams = Math.round(g.data * 10) / 10;
  }
  let kcal: number | null = null;
  if (parsed.data.kcal && !isMinorOrUnknown(ctx.age)) {
    const k = Number(parsed.data.kcal.replace(",", "."));
    if (!Number.isFinite(k) || k < 0 || k > 5000) return fail("Energia inválida.");
    kcal = Math.round(k);
  }
  await db.insert(foodEntries).values({
    userId: ctx.user.id,
    date: parsed.data.date,
    slot: parsed.data.slot,
    source: "manual",
    name: parsed.data.name,
    quantityG: grams,
    portionLabel: grams ? fmtGrams(grams) : null,
    kcal,
    estimated: true,
  });
  await trackFeature(ctx.user.id, "diario_alimentar");
  revalidateApp();
  return done(`${parsed.data.name} registrado.`);
}

/* ---------------------------------- Foto --------------------------------- */

export type PhotoItem = { name: string; grams: number; confidence: "alta" | "media" | "baixa"; tacoId: number | null; tacoName: string | null };

export async function identifyPhotoAction(dataUrl: string): Promise<ActionResult<{ items: PhotoItem[]; note: string }>> {
  const ctx = await getActionContext();
  const blocked = await photoBlocker(ctx.profile, ctx.age);
  if (blocked) return fail(blocked);
  if (!(await takeSlot(`foto:${ctx.user.id}`, 10, 24 * 60))) return fail("Limite de 10 fotos por dia atingido. Registre pela busca ou manualmente.");
  try {
    const { identifyFoodsInPhoto } = await import("@/lib/ai/food-photo");
    const { foods, note } = await identifyFoodsInPhoto(dataUrl, ctx.user.id);
    const items = foods.map((f) => {
      const match = searchFoods(f.name, 1)[0] ?? null;
      return { ...f, tacoId: match?.tacoId ?? null, tacoName: match?.name ?? null };
    });
    return done(undefined, { items, note });
  } catch (err) {
    console.error("[foto-ia]", safeErrorMessage(err));
    return fail(aiErrorMessage(err, "Não foi possível analisar a foto."));
  }
}

const photoSaveSchema = z.object({
  date: zDate,
  slot: zSlot,
  items: z
    .array(z.object({ name: z.string().trim().min(2).max(80), grams: z.number().positive().max(1500), tacoId: z.number().int().positive().nullable() }))
    .min(1, { error: "Nenhum alimento para registrar." })
    .max(12),
});

/** Salva os itens da foto que a pessoa conferiu (sempre marcados como estimativa). */
export async function addPhotoEntries(input: { date: string; slot: string; items: Array<{ name: string; grams: number; tacoId: number | null }> }): Promise<ActionResult> {
  const parsed = parse(photoSaveSchema, input);
  if (!parsed.ok) return fail(parsed.error);
  const { ctx, error } = await diaryContext(parsed.data.date);
  if (error) return fail(error);
  if (await photoBlocker(ctx.profile, ctx.age)) return fail("A identificação por foto não está disponível.");
  const rows = parsed.data.items.map((item) => {
    const food = item.tacoId ? getFood(item.tacoId) : null;
    const grams = Math.round(item.grams);
    return {
      userId: ctx.user.id,
      date: parsed.data.date,
      slot: parsed.data.slot,
      source: "foto",
      foodRef: food ? String(food.tacoId) : null,
      name: food?.name ?? item.name,
      quantityG: grams,
      portionLabel: `≈ ${fmtGrams(grams)} (estimado pela foto)`,
      estimated: true,
      ...(food ? stored(scaleNutrients(food.per100, grams)) : {}),
    };
  });
  await db.insert(foodEntries).values(rows);
  await trackFeature(ctx.user.id, "diario_alimentar");
  revalidateApp();
  return done(`${rows.length} ${rows.length === 1 ? "alimento registrado" : "alimentos registrados"}.`);
}

/* -------------------------------- Excluir -------------------------------- */

export async function deleteFoodEntry(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  if (!isUuid(id)) return fail("Registro não encontrado.");
  const deleted = await db
    .delete(foodEntries)
    .where(and(eq(foodEntries.id, id), eq(foodEntries.userId, user.id)))
    .returning({ id: foodEntries.id });
  if (deleted.length === 0) return fail("Registro não encontrado.");
  revalidateApp();
  return done("Registro removido.");
}
