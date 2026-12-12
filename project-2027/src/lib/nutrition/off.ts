/**
 * Produtos industrializados pelo código de barras, com os dados do rótulo publicados no Open Food
 * Facts (base colaborativa e aberta, licença ODbL). Aqui ficam as partes puras: validação do
 * código (GTIN) e leitura da resposta da API. A consulta em si (com cache) fica em barcode.ts.
 */
import type { Nutrients } from "@/lib/nutrition/foods";

/** EAN-8, UPC-A (12), EAN-13 ou GTIN-14 com dígito verificador correto. */
export function isValidGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  let sum = 0;
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i]! * w;
  return (10 - (sum % 10)) % 10 === check;
}

/** Só os dígitos (o leitor às vezes devolve espaços ou hífens). */
export function cleanBarcode(raw: string): string {
  return raw.replace(/\D/g, "");
}

export type Product = {
  barcode: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  /** Gramas (ou ml) de uma porção, quando o rótulo informa. */
  servingG: number | null;
  /** Valores por 100 g (ou 100 ml) do rótulo. */
  per100: Nutrients;
  imageUrl: string | null;
};

type OffNutriments = Record<string, unknown>;

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const round = (v: number | null, digits: number) => (v === null ? null : Math.round(v * 10 ** digits) / 10 ** digits);

/** Lê a resposta da API v2 do Open Food Facts. null quando o produto não existe ou não tem nome. */
export function parseOffProduct(barcode: string, json: unknown): Product | null {
  const body = json as { status?: number; product?: Record<string, unknown> } | null;
  if (!body || body.status !== 1 || !body.product) return null;
  const p = body.product;
  const name = [p.product_name_pt, p.product_name, p.generic_name].find((v): v is string => typeof v === "string" && v.trim().length > 0)?.trim();
  if (!name) return null;
  const n = (p.nutriments ?? {}) as OffNutriments;
  const kj = num(n["energy-kj_100g"]);
  const kcal = num(n["energy-kcal_100g"]) ?? (kj !== null ? kj / 4.184 : null);
  const sodiumG = num(n["sodium_100g"]) ?? (num(n["salt_100g"]) !== null ? num(n["salt_100g"])! / 2.5 : null);
  const mg = (v: unknown) => {
    const g = num(v);
    return g === null ? null : g * 1000;
  };
  const brands = typeof p.brands === "string" ? p.brands.split(",")[0]?.trim() || null : null;
  return {
    barcode,
    name: name.slice(0, 120),
    brand: brands ? brands.slice(0, 80) : null,
    quantity: typeof p.quantity === "string" && p.quantity.trim() ? p.quantity.trim().slice(0, 40) : null,
    servingG: round(num(p.serving_quantity), 1),
    per100: {
      kcal: round(kcal, 0),
      proteinG: round(num(n["proteins_100g"]), 1),
      carbsG: round(num(n["carbohydrates_100g"]), 1),
      fatG: round(num(n["fat_100g"]), 1),
      fiberG: round(num(n["fiber_100g"]), 1),
      calciumMg: round(mg(n["calcium_100g"]), 0),
      ironMg: round(mg(n["iron_100g"]), 1),
      sodiumMg: round(sodiumG === null ? null : sodiumG * 1000, 0),
    },
    imageUrl: typeof p.image_front_small_url === "string" && p.image_front_small_url.startsWith("https://") ? p.image_front_small_url : null,
  };
}
