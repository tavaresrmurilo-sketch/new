import { and, eq, gte, lte } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { cookedRecipe, planMonth } from "@/app/(app)/nutricao/actions";
import { addDays, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { meals, recipes } from "@/lib/db/schema";
import { allRecipeAllergens } from "@/lib/nutrition/engine";
import { actAs, createUser, TZ, type TestUser } from "./helpers";

let person: TestUser;
let other: TestUser;
const today = () => zonedNow(TZ).date;

beforeAll(async () => {
  person = await createUser({ onboarding: { allergies: ["leite", "amendoim"] } });
  other = await createUser();
});

describe("alimentação avançada", () => {
  it("planeja as próximas 4 semanas só com receitas seguras para as alergias, sem repetir horário", async () => {
    actAs(person);
    const result = await planMonth();
    expect(result.ok).toBe(true);
    const rows = await db
      .select({ date: meals.date, slot: meals.slot, recipeId: meals.recipeId })
      .from(meals)
      .where(and(eq(meals.userId, person.id), gte(meals.date, today()), lte(meals.date, addDays(today(), 27))));
    expect(rows.length).toBeGreaterThan(40);
    // Um horário por refeição em cada dia, e nada com leite ou amendoim.
    const keys = rows.map((r) => `${r.date}:${r.slot}`);
    expect(new Set(keys).size).toBe(keys.length);
    const used = await db.select().from(recipes).where(eq(recipes.id, rows[0]!.recipeId!));
    expect(used).toHaveLength(1);
    for (const id of new Set(rows.map((r) => r.recipeId!))) {
      const [r] = await db.select({ ingredients: recipes.ingredients }).from(recipes).where(eq(recipes.id, id));
      const allergens = allRecipeAllergens(r!.ingredients);
      expect(allergens, id).not.toContain("leite");
      expect(allergens, id).not.toContain("amendoim");
    }
    // Rodar de novo não duplica nada: só preenche o que estiver vazio.
    await planMonth();
    const again = await db.select({ id: meals.id }).from(meals).where(and(eq(meals.userId, person.id), gte(meals.date, today()), lte(meals.date, addDays(today(), 27))));
    expect(again.length).toBe(rows.length);
    // A conta de outra pessoa não ganhou refeições.
    expect(await db.select().from(meals).where(eq(meals.userId, other.id))).toEqual([]);
  });

  it("terminei de cozinhar: registra a receita feita hoje; receitas com alérgenos são recusadas", async () => {
    const all = await db.select({ id: recipes.id, title: recipes.title, ingredients: recipes.ingredients, slots: recipes.slots }).from(recipes).where(eq(recipes.source, "app"));
    const safe = all.find((r) => allRecipeAllergens(r.ingredients).length === 0)!;
    const withMilk = all.find((r) => allRecipeAllergens(r.ingredients).includes("leite"))!;
    actAs(person);
    const ok = await cookedRecipe(safe.id);
    expect(ok).toMatchObject({ ok: true });
    const [row] = await db
      .select()
      .from(meals)
      .where(and(eq(meals.userId, person.id), eq(meals.recipeId, safe.id), eq(meals.date, today()), eq(meals.status, "feita")));
    expect(row).toBeTruthy();
    const blocked = await cookedRecipe(withMilk.id);
    expect(blocked.ok).toBe(false);
    expect(await cookedRecipe("nao-e-um-id")).toMatchObject({ ok: false, error: "Receita não encontrada." });
  });
});
