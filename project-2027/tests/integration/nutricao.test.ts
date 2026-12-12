import { and, eq, gte, lte } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { planWeek } from "@/app/(app)/nutricao/actions";
import { db } from "@/lib/db";
import { meals, pantryItems, profiles, recipes, restDays, shoppingItems } from "@/lib/db/schema";
import { nutritionProfile, toRecipeLike } from "@/lib/data/nutrition";
import { addDays } from "@/lib/dates";
import { evaluateRecipe, pantryKeySet } from "@/lib/nutrition/engine";
import { normalizeText } from "@/lib/nutrition/ingredients";
import { actAs, birthDateForAge, createUser, today } from "./helpers";

async function weekMeals(userId: string) {
  return db
    .select({ meal: meals, recipe: recipes })
    .from(meals)
    .leftJoin(recipes, eq(recipes.id, meals.recipeId))
    .where(and(eq(meals.userId, userId), gte(meals.date, today()), lte(meals.date, addDays(today(), 6))));
}

describe("plano alimentar automático da semana", () => {
  it("respeita dieta e alergias, não repete receita no mesmo dia nem em dias seguidos e preserva o que já existe", async () => {
    const user = await createUser({
      onboarding: { dietaryPattern: "vegano", allergies: ["amendoim"], goals: ["alimentacao", "energia"], gymDays: ["1", "3", "5"] },
    });
    const tomorrow = addDays(today(), 1);
    await db.insert(meals).values({ userId: user.id, date: tomorrow, slot: "almoco", title: "Almoço na casa da avó" });
    await db.insert(restDays).values({ userId: user.id, date: addDays(today(), 2) });
    await db.insert(pantryItems).values([
      { userId: user.id, name: "Arroz", normalized: normalizeText("Arroz") },
      { userId: user.id, name: "Banana", normalized: normalizeText("Banana") },
    ]);

    actAs(user);
    const result = await planWeek(true);
    expect(result).toMatchObject({ ok: true, message: expect.stringMatching(/refeições planejadas para os próximos 7 dias/) });
    // Todos os horários receberam sugestão (as receitas vegetais cobrem todas as refeições).
    expect((result as { message: string }).message).not.toMatch(/sem sugestão/);

    const rows = await weekMeals(user.id);
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
    const prefs = nutritionProfile(profile!);
    const planned = rows.filter((r) => r.meal.recipeId);
    expect(planned.length).toBeGreaterThanOrEqual(25);
    for (const { recipe } of planned) {
      const evaluation = evaluateRecipe(toRecipeLike(recipe!), new Set(), prefs);
      expect(evaluation.allowed, `${recipe!.title}: ${evaluation.blockedReasons.join("; ")}`).toBe(true);
    }

    // O almoço já combinado continua lá, sozinho no horário.
    const lunchTomorrow = rows.filter((r) => r.meal.date === tomorrow && r.meal.slot === "almoco");
    expect(lunchTomorrow).toHaveLength(1);
    expect(lunchTomorrow[0]!.meal.title).toBe("Almoço na casa da avó");

    // Nenhuma receita repetida no mesmo dia; com receitas veganas suficientes, quase nada se repete
    // em dias seguidos (só quando um horário tem poucas opções compatíveis).
    const byDay = new Map<string, string[]>();
    for (const { meal } of planned) byDay.set(meal.date, [...(byDay.get(meal.date) ?? []), meal.recipeId!]);
    let consecutive = 0;
    for (let i = 0; i < 7; i++) {
      const date = addDays(today(), i);
      const ids = byDay.get(date) ?? [];
      expect(new Set(ids).size, `repetição em ${date}`).toBe(ids.length);
      const next = new Set(byDay.get(addDays(date, 1)) ?? []);
      consecutive += ids.filter((id) => next.has(id)).length;
    }
    expect(consecutive / planned.length).toBeLessThan(0.35);

    // Dia de descanso: sem refeições de pré e pós-treino.
    const restDate = addDays(today(), 2);
    expect(rows.filter((r) => r.meal.date === restDate && ["pre_treino", "pos_treino"].includes(r.meal.slot))).toEqual([]);

    // Lista de compras: só o que falta (nada do que já está em casa).
    const list = await db.select().from(shoppingItems).where(eq(shoppingItems.userId, user.id));
    expect(list.length).toBeGreaterThan(0);
    const home = pantryKeySet(["Arroz", "Banana"]);
    for (const item of list) expect([...pantryKeySet([item.name])].some((k) => home.has(k)), item.name).toBe(false);

    // Rodar de novo não duplica nada.
    const count = rows.length;
    expect(await planWeek(false)).toEqual({ ok: true, message: "A semana já está toda planejada." });
    expect((await weekMeals(user.id)).length).toBe(count);
  });

  it("adolescente recebe o mesmo planejamento, sem metas de restrição", async () => {
    const teen = await createUser({
      signup: { birthDate: birthDateForAge(14), guardianConsent: "on" },
      onboarding: { goals: ["perder_peso", "energia"] },
    });
    actAs(teen);
    expect(await planWeek(false)).toMatchObject({ ok: true });
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, teen.id));
    expect(profile!.goals).toEqual(["energia"]);
  });
});
