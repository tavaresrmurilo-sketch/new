import type { MealSlot, RecipeIngredient, RecipeSubstitution } from "@/lib/db/schema";
import type { LibraryRecipe } from "../recipe-library";

/** Ingrediente: chave do catálogo, nome exibido, quantidade e se é opcional. */
export function i(key: string, name: string, quantity?: string, optional?: boolean): RecipeIngredient {
  return { key, name, ...(quantity ? { quantity } : {}), ...(optional ? { optional: true } : {}) };
}

/** Substituição: ingrediente e opções (as que tiverem alérgeno da pessoa são escondidas). */
export function sub(ingredient: string, ...options: string[]): RecipeSubstitution {
  return { ingredient, options };
}

type Extra = {
  difficulty?: "facil" | "media";
  servings?: number;
  substitutions?: RecipeSubstitution[];
  tags?: string[];
  tips?: string;
};

/** Receita da biblioteca em formato compacto (os campos opcionais têm padrão sensato). */
export function rec(
  slug: string,
  title: string,
  description: string,
  slots: MealSlot[],
  prepMinutes: number,
  ingredients: RecipeIngredient[],
  steps: string[],
  extra: Extra = {},
): LibraryRecipe {
  return {
    slug,
    title,
    description,
    slots,
    prepMinutes,
    difficulty: extra.difficulty ?? (prepMinutes > 30 ? "media" : "facil"),
    servings: extra.servings ?? 1,
    ingredients,
    steps,
    substitutions: extra.substitutions ?? [],
    tags: extra.tags ?? [],
    tips: extra.tips ?? "",
  };
}
