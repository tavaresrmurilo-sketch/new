import { describe, expect, it } from "vitest";
import { evaluateRecipe, goalMatch, recipeFoodGroups, type NutritionProfile, type RecipeLike } from "@/lib/nutrition/engine";

const recipe = (id: string, keys: Array<[string, boolean?]>): RecipeLike => ({
  id,
  title: id,
  slots: ["almoco"],
  prepMinutes: 15,
  ingredients: keys.map(([key, optional]) => ({ key, name: key, optional })),
  substitutions: [],
  tags: [],
});

const salada = recipe("salada", [["tomate"], ["cenoura"], ["alface"]]);
const arrozFrango = recipe("arroz-frango", [["arroz"], ["frango"], ["tomate"]]);
const arrozFeijao = recipe("arroz-feijao", [["arroz"], ["feijao"]]);
const pao = recipe("pao", [["pao"], ["queijo", true]]);

const profile = (goals: string[]): NutritionProfile => ({ allergies: [], dietaryPattern: "onivoro", dislikes: [], likes: [], goals });

describe("sugestões conforme o objetivo (sem calorias)", () => {
  it("conta grupos de alimentos dos ingredientes obrigatórios; leguminosas contam como proteína", () => {
    expect(recipeFoodGroups(arrozFrango)).toEqual({ protein: 1, produce: 1, grains: 1 });
    expect(recipeFoodGroups(arrozFeijao)).toEqual({ protein: 1, produce: 0, grains: 1 });
    expect(recipeFoodGroups(pao)).toEqual({ protein: 0, produce: 0, grains: 1 }); // queijo é opcional
  });

  it("dá um bônus pequeno e uma explicação curta para o objetivo", () => {
    expect(goalMatch(arrozFrango, ["ganhar_massa"])).toEqual({ bonus: 8, hint: "Fonte de proteína" });
    expect(goalMatch(salada, ["alimentacao"])).toEqual({ bonus: 6, hint: "Com frutas, verduras ou legumes" });
    expect(goalMatch(arrozFeijao, ["condicionamento"])).toEqual({ bonus: 5, hint: "Carboidrato e proteína" });
    expect(goalMatch(pao, ["ganhar_massa", "alimentacao"])).toEqual({ bonus: 0, hint: null });
    expect(goalMatch(arrozFrango, [])).toEqual({ bonus: 0, hint: null });
    expect(goalMatch(arrozFrango, ["sono"])).toEqual({ bonus: 0, hint: null });
  });

  it("usa o objetivo de maior bônus quando há vários", () => {
    expect(goalMatch(arrozFrango, ["saude_geral", "ganhar_massa"]).hint).toBe("Fonte de proteína");
  });

  it("o objetivo reordena sugestões empatadas, mas nunca libera receita bloqueada", () => {
    const pantry = new Set<string>();
    const neutral = evaluateRecipe(arrozFrango, pantry, profile([]));
    const withGoal = evaluateRecipe(arrozFrango, pantry, profile(["ganhar_massa"]));
    expect(withGoal.score - neutral.score).toBe(8);
    expect(withGoal.goalHint).toBe("Fonte de proteína");
    const vegan = evaluateRecipe(arrozFrango, pantry, { ...profile(["ganhar_massa"]), dietaryPattern: "vegano" });
    expect(vegan.allowed).toBe(false);
  });
});
