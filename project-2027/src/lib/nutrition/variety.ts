import { addDays } from "@/lib/dates";
import { recipeFamily, type RecipeLike } from "./engine";

/**
 * Regras de variedade da semana (usadas no planejamento automático e na troca de uma refeição).
 * Em ordem de preferência: receita ainda não usada, família com menos de 2 pratos e diferente da do
 * dia anterior; depois regras mais frouxas, para nunca deixar um horário vazio sem necessidade.
 */
export class WeekVariety {
  private recipeUses = new Map<string, number>();
  private familyUses = new Map<string, number>();
  private byDate = new Map<string, { recipes: Set<string>; families: Set<string> }>();

  add(recipe: Pick<RecipeLike, "id" | "title" | "tags">, date: string) {
    const family = recipeFamily(recipe);
    this.recipeUses.set(recipe.id, (this.recipeUses.get(recipe.id) ?? 0) + 1);
    this.familyUses.set(family, (this.familyUses.get(family) ?? 0) + 1);
    const day = this.byDate.get(date) ?? { recipes: new Set<string>(), families: new Set<string>() };
    day.recipes.add(recipe.id);
    day.families.add(family);
    this.byDate.set(date, day);
  }

  pick<T extends { recipe: Pick<RecipeLike, "id" | "title" | "tags"> }>(candidates: T[], date: string): T | null {
    const today = this.byDate.get(date);
    const near = [this.byDate.get(addDays(date, -1)), this.byDate.get(addDays(date, 1))];
    const inNear = (id: string) => near.some((d) => d?.recipes.has(id));
    const familyNear = (f: string) => near.some((d) => d?.families.has(f));
    const uses = (id: string) => this.recipeUses.get(id) ?? 0;
    const famUses = (f: string) => this.familyUses.get(f) ?? 0;
    const rules: Array<(c: T, family: string) => boolean> = [
      (c, f) => uses(c.recipe.id) === 0 && famUses(f) < 2 && !today?.families.has(f) && !familyNear(f),
      (c, f) => uses(c.recipe.id) === 0 && famUses(f) < 3 && !today?.families.has(f),
      (c) => uses(c.recipe.id) < 2 && !today?.recipes.has(c.recipe.id) && !inNear(c.recipe.id),
      (c) => !today?.recipes.has(c.recipe.id) && !inNear(c.recipe.id),
      (c) => !today?.recipes.has(c.recipe.id),
    ];
    for (const rule of rules) {
      const found = candidates.find((c) => rule(c, recipeFamily(c.recipe)));
      if (found) return found;
    }
    return null;
  }
}
