import { describe, expect, it } from "vitest";
import { validateAiRecipe, violatesDiet, type RawAiRecipe } from "@/lib/ai/recipe-validation";
import type { NutritionProfile } from "@/lib/nutrition/engine";

const profile = (patch: Partial<NutritionProfile> = {}): NutritionProfile => ({ allergies: [], dietaryPattern: "onivoro", dislikes: [], likes: [], ...patch });

const raw = (patch: Partial<RawAiRecipe> = {}): RawAiRecipe => ({
  title: "Wrap de frango com salada",
  description: "Rápido e completo para o almoço.",
  prepMinutes: 15,
  servings: 1,
  slots: ["almoco", "inexistente"],
  ingredients: [
    { name: "Tortilha de milho", quantity: "1 unidade", optional: false },
    { name: "Frango desfiado", quantity: "100 g", optional: false },
    { name: "Alface", quantity: "a gosto", optional: false },
  ],
  steps: ["1. Aqueça a tortilha", "2. Recheie e enrole"],
  substitutions: [{ ingredient: "Frango", options: ["atum", "ovo cozido"] }],
  tips: "Leve na marmita.",
  ...patch,
});

describe("validação das receitas criadas pela IA", () => {
  it("aceita receita adequada e limpa campos", () => {
    const r = validateAiRecipe(raw(), profile());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.recipe.slots).toEqual(["almoco"]);
    expect(r.recipe.steps[0]).toBe("Aqueça a tortilha");
    expect(r.recipe.ingredients[1].key).toBe("frango");
  });

  it("recusa receita com alérgeno do atleta, mesmo citado só no texto", () => {
    expect(validateAiRecipe(raw({ ingredients: [...raw().ingredients, { name: "Pasta de amendoim", quantity: "1 colher", optional: true }] }), profile({ allergies: ["amendoim"] })).ok).toBe(false);
    expect(validateAiRecipe(raw({ steps: ["Polvilhe amendoim picado por cima"] }), profile({ allergies: ["amendoim"] })).ok).toBe(false);
  });

  it("remove substituições que tenham alérgeno, sem descartar a receita", () => {
    const r = validateAiRecipe(raw(), profile({ allergies: ["ovo"] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.recipe.substitutions[0].options).toEqual(["atum"]);
  });

  it("recusa linguagem de dieta restritiva", () => {
    const r = validateAiRecipe(raw({ tips: "Ótima para déficit calórico, só 300 kcal." }), profile());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/dieta/);
  });

  it("respeita padrão alimentar também fora do catálogo", () => {
    expect(validateAiRecipe(raw(), profile({ dietaryPattern: "vegetariano" })).ok).toBe(false);
    expect(violatesDiet("hambúrguer vegetal", "vegano")).toBe(false);
    expect(violatesDiet("queijo de castanha", "vegano")).toBe(false);
    expect(violatesDiet("queijo minas", "vegano")).toBe(true);
    expect(violatesDiet("filé de tilápia", "pescetariano")).toBe(false);
  });

  it("recusa receita incompleta", () => {
    expect(validateAiRecipe(raw({ steps: [] }), profile()).ok).toBe(false);
    expect(validateAiRecipe(raw({ title: "" }), profile()).ok).toBe(false);
  });
});

describe("padrão alimentar em texto livre", () => {
  it("diferencia versões vegetais de ingredientes animais", () => {
    expect(violatesDiet("carne de soja refogada", "vegetariano")).toBe(false);
    expect(violatesDiet("frango ao molho de soja", "vegetariano")).toBe(true);
    expect(violatesDiet("leite de coco", "vegano")).toBe(false);
    expect(violatesDiet("ovos cozidos", "vegano")).toBe(true);
    expect(violatesDiet("ovos cozidos", "vegetariano")).toBe(false);
  });
});
