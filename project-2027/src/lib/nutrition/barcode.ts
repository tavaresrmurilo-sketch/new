import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { foodProducts } from "@/lib/db/schema";
import type { Nutrients } from "@/lib/nutrition/foods";
import { isValidGtin, parseOffProduct, type Product } from "@/lib/nutrition/off";
import { recordApiUsage } from "@/lib/usage";
import { safeErrorMessage } from "@/lib/safe-log";

export type LookupResult = { status: "found"; product: Product } | { status: "not_found" } | { status: "invalid" } | { status: "unavailable" };

const FOUND_TTL_MS = 30 * 86_400_000;
const MISSING_TTL_MS = 86_400_000;
/** O Open Food Facts pede que apps se identifiquem; nenhum dado da pessoa vai junto, só o código. */
const USER_AGENT = "PROJECT2027/1.0 (+https://project-2027-app.vercel.app)";

function fromRow(row: typeof foodProducts.$inferSelect): Product {
  return {
    barcode: row.barcode,
    name: row.name ?? "Produto",
    brand: row.brand,
    quantity: row.quantity,
    servingG: row.servingG,
    per100: (row.per100 ?? {}) as Nutrients,
    imageUrl: row.imageUrl,
  };
}

/**
 * Produto pelo código de barras: primeiro o cache (30 dias; "não encontrado" por 1 dia), depois o
 * Open Food Facts. Falha de rede ou serviço fora do ar devolve "unavailable" (sem inventar dados).
 */
export async function lookupProduct(barcode: string, fetcher: typeof fetch = fetch): Promise<LookupResult> {
  if (!isValidGtin(barcode)) return { status: "invalid" };
  const [cached] = await db.select().from(foodProducts).where(eq(foodProducts.barcode, barcode)).limit(1);
  const age = cached ? Date.now() - cached.fetchedAt.getTime() : Infinity;
  if (cached?.found && age < FOUND_TTL_MS) return { status: "found", product: fromRow(cached) };
  if (cached && !cached.found && age < MISSING_TTL_MS) return { status: "not_found" };

  let json: unknown;
  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,product_name_pt,generic_name,brands,quantity,serving_quantity,nutriments,image_front_small_url`;
    const res = await fetcher(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(6000), cache: "no-store" });
    await recordApiUsage("openfoodfacts", "consultas");
    if (res.status === 404) json = { status: 0 };
    else if (!res.ok) throw new Error(`HTTP ${res.status}`);
    else json = await res.json();
  } catch (error) {
    await recordApiUsage("openfoodfacts", "erros");
    console.error("[codigo-de-barras] consulta falhou:", safeErrorMessage(error));
    // Com cache antigo, melhor o dado antigo do rótulo do que nada.
    if (cached?.found) return { status: "found", product: fromRow(cached) };
    return { status: "unavailable" };
  }

  const product = parseOffProduct(barcode, json);
  const values = product
    ? { found: true, name: product.name, brand: product.brand, quantity: product.quantity, servingG: product.servingG, per100: product.per100 as Record<string, number | null>, imageUrl: product.imageUrl, fetchedAt: new Date() }
    : { found: false, name: null, brand: null, quantity: null, servingG: null, per100: null, imageUrl: null, fetchedAt: new Date() };
  await db
    .insert(foodProducts)
    .values({ barcode, ...values })
    .onConflictDoUpdate({ target: foodProducts.barcode, set: values });
  return product ? { status: "found", product } : { status: "not_found" };
}
