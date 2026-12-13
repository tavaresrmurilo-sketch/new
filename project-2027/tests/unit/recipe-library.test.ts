import { describe, expect, it } from "vitest";
import { allRecipeAllergens, evaluateRecipe, pantryKeySet, safeSubstitutions, type RecipeLike } from "@/lib/nutrition/engine";
import { detectAllergensInText, ingredientInfo, resolveIngredientKey } from "@/lib/nutrition/ingredients";
import { RECIPE_LIBRARY } from "@/lib/nutrition/recipe-library";

const asRecipe = (r: (typeof RECIPE_LIBRARY)[number], index: number): RecipeLike => ({ ...r, id: `lib-${index}`, slots: [...r.slots] });

describe("biblioteca de receitas", () => {
  it("tem slugs únicos e todas as receitas completas", () => {
    const slugs = RECIPE_LIBRARY.map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const r of RECIPE_LIBRARY) {
      expect(r.ingredients.length, r.slug).toBeGreaterThan(0);
      expect(r.steps.length, r.slug).toBeGreaterThan(0);
      expect(r.slots.length, r.slug).toBeGreaterThan(0);
      expect(r.prepMinutes, r.slug).toBeGreaterThan(0);
    }
  });

  // Variedade: uma semana inteira (7 dias) sem repetir prato em cada refeição, com folga.
  it("tem pelo menos 200 receitas, sem títulos repetidos e com opções para cada refeição", () => {
    expect(RECIPE_LIBRARY.length).toBeGreaterThanOrEqual(200);
    const titles = RECIPE_LIBRARY.map((r) => r.title.trim().toLowerCase());
    expect(titles.filter((t, idx) => titles.indexOf(t) !== idx)).toEqual([]);
    const perSlot = new Map<string, number>();
    for (const r of RECIPE_LIBRARY) for (const s of r.slots) perSlot.set(s, (perSlot.get(s) ?? 0) + 1);
    for (const slot of ["cafe_da_manha", "lanche_manha", "almoco", "lanche_tarde", "jantar", "ceia", "pre_treino", "pos_treino"]) {
      expect(perSlot.get(slot) ?? 0, slot).toBeGreaterThanOrEqual(14);
    }
    const quick = RECIPE_LIBRARY.filter((r) => r.prepMinutes <= 15).length;
    expect(quick).toBeGreaterThanOrEqual(60);
  });

  it("usa apenas ingredientes do catálogo", () => {
    for (const r of RECIPE_LIBRARY) for (const ing of r.ingredients) expect(ingredientInfo(ing.key), `${r.slug}: ${ing.key}`).toBeTruthy();
  });

  // Alergia é o ponto mais sensível: nenhum texto pode sugerir um alérgeno que a receita não declara
  // nos ingredientes (senão a receita apareceria para quem tem a alergia).
  it("não cita alérgenos fora dos ingredientes declarados", () => {
    const problems: string[] = [];
    for (const r of RECIPE_LIBRARY) {
      const declared = new Set(allRecipeAllergens(r.ingredients));
      const texts = [r.title, r.description, ...r.steps, r.tips ?? "", ...r.substitutions.map((s) => s.ingredient)];
      for (const text of texts) {
        const extra = detectAllergensInText(text).filter((a) => !declared.has(a));
        if (extra.length) problems.push(`${r.slug}: ${extra.join(", ")} em "${text}"`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("nenhuma receita liberada mostra alérgeno do atleta, nem nas substituições", () => {
    const allergens = ["amendoim", "leite", "ovo", "gluten", "castanhas", "soja", "peixe", "frutos_do_mar", "gergelim"];
    const everything = pantryKeySet([]);
    RECIPE_LIBRARY.forEach((r, index) => {
      for (const allergen of allergens) {
        const profile = { allergies: [allergen], dietaryPattern: "onivoro", dislikes: [], likes: [] };
        const evaluation = evaluateRecipe(asRecipe(r, index), everything, profile);
        if (!evaluation.allowed) continue;
        const visible = [...r.ingredients.map((i) => i.name), ...r.steps, r.tips ?? "", ...safeSubstitutions(r.substitutions, profile).flatMap((s) => s.options)];
        for (const text of visible) expect(detectAllergensInText(text), `${r.slug} (${allergen}): "${text}"`).not.toContain(allergen);
      }
    });
  });

  it("bloqueia ingrediente cujo nome cita alérgeno mesmo com chave neutra", () => {
    const recipe: RecipeLike = {
      id: "x",
      title: "Torrada",
      slots: ["lanche_tarde"],
      prepMinutes: 5,
      ingredients: [
        { key: "pao_frances", name: "Pão francês", quantity: "1" },
        { key: "mel", name: "Mel ou pasta de amendoim", quantity: "a gosto", optional: true },
      ],
      substitutions: [],
      tags: [],
    };
    const evaluation = evaluateRecipe(recipe, pantryKeySet(["pão francês", "mel"]), { allergies: ["amendoim"], dietaryPattern: "onivoro", dislikes: [], likes: [] });
    expect(evaluation.allowed).toBe(false);
    expect(evaluation.blockedReasons.join(" ")).toMatch(/amendoim/i);
  });

  it("papel-manteiga não é laticínio", () => {
    expect(detectAllergensInText("asse sobre papel-manteiga")).toEqual([]);
    expect(detectAllergensInText("passe manteiga no pão")).toContain("leite");
    expect(resolveIngredientKey("manteiga")).toBe("manteiga");
  });
});
