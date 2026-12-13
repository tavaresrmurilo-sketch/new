import { and, eq, gte, lte } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { planWeek, setMealStatus, swapMeal } from "@/app/(app)/nutricao/actions";
import { db } from "@/lib/db";
import { meals, profiles, recipes } from "@/lib/db/schema";
import { nutritionProfile, toRecipeLike } from "@/lib/data/nutrition";
import { addDays } from "@/lib/dates";
import { evaluateRecipe } from "@/lib/nutrition/engine";
import { actAs, createUser, today, type TestUser } from "./helpers";

let A: TestUser;
let B: TestUser;

async function weekMeals(userId: string) {
  return db
    .select({ meal: meals, recipe: recipes })
    .from(meals)
    .leftJoin(recipes, eq(recipes.id, meals.recipeId))
    .where(and(eq(meals.userId, userId), gte(meals.date, today()), lte(meals.date, addDays(today(), 6))));
}

const DISLIKED = ["beterraba", "quiabo", "ovo"];

beforeAll(async () => {
  A = await createUser({ onboarding: { allergies: ["leite"], dislikes: "Beterraba, Quiabo, Ovo" } });
  B = await createUser();
});

describe("troca de uma refeição planejada", () => {
  it("o plano da semana não usa alimentos que a pessoa não gosta", async () => {
    actAs(A);
    expect(await planWeek(false)).toMatchObject({ ok: true });
    const planned = (await weekMeals(A.id)).filter((r) => r.recipe);
    expect(planned.length).toBeGreaterThanOrEqual(20);
    for (const { recipe } of planned) {
      const keys = recipe!.ingredients.filter((i) => !i.optional).map((i) => i.key);
      expect(keys.filter((k) => DISLIKED.includes(k)), recipe!.title).toEqual([]);
    }
  });

  it("outra opção troca por uma receita compatível, que não repete o dia nem volta atrás", async () => {
    actAs(A);
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, A.id));
    const prefs = nutritionProfile(profile!);
    const target = (await weekMeals(A.id)).find((r) => r.recipe && r.meal.date === addDays(today(), 2))!;
    const seen = new Set([target.meal.recipeId]);
    for (let round = 0; round < 3; round++) {
      expect(await swapMeal(target.meal.id)).toMatchObject({ ok: true, message: expect.stringMatching(/^Trocada por /) });
      const [after] = await db.select().from(meals).where(eq(meals.id, target.meal.id));
      expect(after!.status).toBe("planejada");
      expect(after!.date).toBe(target.meal.date);
      expect(after!.slot).toBe(target.meal.slot);
      seen.add(after!.recipeId);
      const [recipe] = await db.select().from(recipes).where(eq(recipes.id, after!.recipeId!));
      expect(after!.title).toBe(recipe!.title);
      const evaluation = evaluateRecipe(toRecipeLike(recipe!), new Set(), prefs);
      expect(evaluation.allowed, evaluation.blockedReasons.join("; ")).toBe(true);
      expect(evaluation.disliked).toEqual([]);
      const sameDay = (await weekMeals(A.id)).filter((r) => r.meal.date === after!.date && r.meal.id !== after!.id);
      expect(sameDay.map((r) => r.meal.recipeId)).not.toContain(after!.recipeId);
    }
    // Cada toque traz uma receita nova: nunca volta à anterior nem à original.
    expect(seen.size).toBe(4);
  });

  it("escolher a receita: aceita uma compatível e recusa uma com alérgeno cadastrado", async () => {
    actAs(A);
    const target = (await weekMeals(A.id)).find((r) => r.recipe && r.meal.slot === "almoco" && r.meal.date === addDays(today(), 3))!;
    const [withMilk] = await db.select().from(recipes).where(eq(recipes.slug, "leite-morno-com-canela-e-mel"));
    const refused = await swapMeal(target.meal.id, withMilk!.id);
    expect(refused).toMatchObject({ ok: false });
    expect((refused as { error: string }).error).toMatch(/Leite morno com canela e mel/);
    const [lentil] = await db.select().from(recipes).where(eq(recipes.slug, "lentilha-legumes-arroz"));
    expect(await swapMeal(target.meal.id, lentil!.id)).toEqual({ ok: true, message: "Trocada por Lentilha refogada com tomate e cenoura." });
    expect(await swapMeal(target.meal.id, lentil!.id)).toEqual({ ok: false, error: "Essa já é a receita planejada." });
  });

  it("não troca refeição de outra conta nem refeição já feita", async () => {
    actAs(A);
    const target = (await weekMeals(A.id)).find((r) => r.recipe && r.meal.date === addDays(today(), 4))!;
    actAs(B);
    expect(await swapMeal(target.meal.id)).toEqual({ ok: false, error: "Refeição não encontrada." });
    const [untouched] = await db.select().from(meals).where(eq(meals.id, target.meal.id));
    expect(untouched!.recipeId).toBe(target.meal.recipeId);

    actAs(A);
    expect(await setMealStatus(target.meal.id, "feita")).toMatchObject({ ok: true });
    expect(await swapMeal(target.meal.id)).toEqual({ ok: false, error: "Só dá para trocar uma refeição que ainda não foi feita." });
    expect(await swapMeal("não é um id")).toMatchObject({ ok: false });
  });
});
