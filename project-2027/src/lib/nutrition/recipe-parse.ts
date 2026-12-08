import type { RecipeIngredient } from "@/lib/db/schema";
import { customIngredientKey } from "./engine";
import { resolveIngredientKey } from "./ingredients";

/**
 * Converte uma linha digitada em ingrediente de receita.
 * "Banana - 2 unidades" → { name: "Banana", quantity: "2 unidades" }; "(opcional)" marca como opcional.
 */
export function parseIngredientLine(line: string): RecipeIngredient | null {
  let text = line.replace(/^[-•*\s]+/, "").trim();
  if (!text) return null;
  const optional = /\(?\bopcional\b\)?/i.test(text);
  text = text.replace(/\(?\bopcional\b\)?/gi, "").trim();
  const [namePart, ...rest] = text.split(/\s[-–—]\s|:\s/);
  const name = namePart.trim().slice(0, 60);
  if (!name) return null;
  const quantity = rest.join(" - ").trim().slice(0, 40) || undefined;
  const key = resolveIngredientKey(name) ?? customIngredientKey(name);
  const ingredient: RecipeIngredient = { key, name: name.charAt(0).toUpperCase() + name.slice(1) };
  if (quantity) ingredient.quantity = quantity;
  if (optional) ingredient.optional = true;
  return ingredient;
}

/** Passos numerados ou não, um por linha. */
export function parseSteps(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.replace(/^\s*\d+\s*[.)-]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 30);
}
