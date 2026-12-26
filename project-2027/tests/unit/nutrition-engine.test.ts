import { describe, expect, it } from "vitest";
import { aggregateMissing, computeRecipeTags, evaluateRecipe, pantryKeySet, suggestRecipes, type NutritionProfile, type RecipeLike } from "@/lib/nutrition/engine";

const profile = (patch: Partial<NutritionProfile> = {}): NutritionProfile => ({ allergies: [], dietaryPattern: "onivoro", dislikes: [], likes: [], ...patch });

const vitamina: RecipeLike = {
  id: "r1",
  title: "Vitamina de banana com aveia",
  slots: ["cafe_da_manha", "lanche_tarde"],
  prepMinutes: 5,
  ingredients: [
    { key: "banana", name: "Banana" },
    { key: "leite", name: "Leite" },
    { key: "aveia", name: "Aveia" },
    { key: "amendoim", name: "Pasta de amendoim", optional: true },
  ],
  substitutions: [{ ingredient: "Leite", options: ["bebida vegetal de aveia"] }],
  tags: [],
};

const omelete: RecipeLike = {
  id: "r2",
  title: "Omelete com queijo",
  slots: ["jantar"],
  prepMinutes: 12,
  ingredients: [
    { key: "ovo", name: "Ovos" },
    { key: "queijo", name: "Queijo" },
  ],
  substitutions: [],
  tags: [],
};

const frango: RecipeLike = {
  id: "r3",
  title: "Arroz com frango",
  slots: ["almoco", "jantar"],
  prepMinutes: 30,
  ingredients: [
    { key: "arroz", name: "Arroz" },
    { key: "frango", name: "Frango" },
  ],
  substitutions: [],
  tags: [],
};

describe("avaliação de receitas", () => {
  it("bloqueia alérgeno mesmo quando o ingrediente é opcional", () => {
    const r = evaluateRecipe(vitamina, new Set(), profile({ allergies: ["amendoim"] }));
    expect(r.allowed).toBe(false);
    expect(r.blockedReasons.join(" ")).toMatch(/amendoim/i);
  });

  it("intolerância à lactose avisa para usar versões sem lactose, sem bloquear", () => {
    const r = evaluateRecipe(vitamina, new Set(), profile({ allergies: ["lactose"] }));
    expect(r.allowed).toBe(true);
    expect(r.warnings.join(" ")).toMatch(/sem lactose/i);
  });

  it("alergia à proteína do leite bloqueia", () => {
    expect(evaluateRecipe(vitamina, new Set(), profile({ allergies: ["leite"] })).allowed).toBe(false);
  });

  it("analisa de novo quando o nome do ingrediente muda: alergia nunca depende de uma resposta antiga", () => {
    const molho = { key: "x_molho_da_casa", name: "Molho da casa" };
    const prato: RecipeLike = { ...omelete, id: "r9", ingredients: [molho], substitutions: [{ ingredient: "Molho da casa", options: ["azeite"] }] };
    const alergia = profile({ allergies: ["amendoim"] });
    expect(evaluateRecipe(prato, new Set(), alergia)).toMatchObject({ allowed: true, substitutionHints: [{ options: ["azeite"] }] });
    molho.name = "Molho de amendoim";
    prato.substitutions[0].options = ["pasta de amendoim"];
    prato.substitutions[0].ingredient = "Molho de amendoim";
    expect(evaluateRecipe(prato, new Set(), alergia)).toMatchObject({ allowed: false, blockedReasons: ["Contém amendoim (molho de amendoim)"], substitutionHints: [] });
  });

  it("avaliar a mesma receita outra vez, para outra pessoa, dá a resposta dela", () => {
    const primeira = JSON.stringify(evaluateRecipe(vitamina, new Set(), profile()));
    expect(evaluateRecipe(vitamina, new Set(), profile({ allergies: ["amendoim"] })).allowed).toBe(false);
    expect(evaluateRecipe(vitamina, new Set(), profile({ dietaryPattern: "vegano", dislikes: ["banana"] }))).toMatchObject({ allowed: false, disliked: ["Banana"] });
    expect(JSON.stringify(evaluateRecipe(vitamina, new Set(), profile()))).toBe(primeira);
  });

  it("respeita o padrão alimentar", () => {
    expect(evaluateRecipe(frango, new Set(), profile({ dietaryPattern: "vegetariano" })).allowed).toBe(false);
    expect(evaluateRecipe(omelete, new Set(), profile({ dietaryPattern: "vegetariano" })).allowed).toBe(true);
    expect(evaluateRecipe(omelete, new Set(), profile({ dietaryPattern: "vegano" })).allowed).toBe(false);
  });

  it("calcula o que já tem em casa e o que falta", () => {
    const pantry = pantryKeySet(["bananas", "leite integral"]);
    const r = evaluateRecipe(vitamina, pantry, profile());
    expect(r.requiredCount).toBe(3);
    expect(r.haveCount).toBe(2);
    expect(r.missing.map((m) => m.key)).toEqual(["aveia"]);
    expect(r.coverage).toBeCloseTo(2 / 3);
  });

  it("ingrediente que não gosta baixa a pontuação e gera aviso", () => {
    const neutral = evaluateRecipe(frango, new Set(), profile());
    const disliked = evaluateRecipe(frango, new Set(), profile({ dislikes: ["frango"] }));
    expect(disliked.score).toBeLessThan(neutral.score);
    expect(disliked.warnings.join(" ")).toMatch(/não gosta/);
  });
});

describe("sugestões", () => {
  it("filtra por refeição, alergia e 'só com o que tenho'", () => {
    const pantry = pantryKeySet(["ovos", "queijo", "arroz"]);
    const all = suggestRecipes({ recipes: [vitamina, omelete, frango], pantry, profile: profile({ allergies: ["amendoim"] }) });
    expect(all.map((e) => e.recipe.id)).not.toContain("r1");
    const dinner = suggestRecipes({ recipes: [vitamina, omelete, frango], pantry, profile: profile(), slot: "jantar", onlyWithPantry: true });
    expect(dinner[0].recipe.id).toBe("r2"); // tem tudo
    expect(dinner.map((e) => e.recipe.id)).toContain("r3"); // falta só 1 item
  });

  it("receitas com algo que a pessoa não gosta ficam fora das sugestões (a menos que pedidas)", () => {
    const prefs = profile({ dislikes: ["Frango"] });
    const ids = suggestRecipes({ recipes: [vitamina, omelete, frango], pantry: new Set(), profile: prefs }).map((e) => e.recipe.id);
    expect(ids).not.toContain("r3");
    const all = suggestRecipes({ recipes: [vitamina, omelete, frango], pantry: new Set(), profile: prefs, includeDisliked: true });
    expect(all.find((e) => e.recipe.id === "r3")?.disliked).toEqual([frango.ingredients.find((i) => i.key === "frango")!.name]);
    // A receita que está sendo trocada não volta como alternativa.
    expect(suggestRecipes({ recipes: [vitamina, omelete, frango], pantry: new Set(), profile: profile(), excludeIds: ["r2"] }).map((e) => e.recipe.id)).not.toContain("r2");
  });

  it("junta os itens que faltam sem repetir (lista de compras)", () => {
    const evals = [vitamina, frango].map((r) => evaluateRecipe(r, new Set(), profile()));
    const missing = aggregateMissing(evals);
    expect(missing.map((m) => m.key).sort()).toEqual(["arroz", "aveia", "banana", "frango", "leite"].sort());
  });

  it("calcula etiquetas a partir dos ingredientes", () => {
    const tags = computeRecipeTags({ ingredients: frango.ingredients, prepMinutes: 30 });
    expect(tags).toContain("sem_gluten");
    expect(tags).toContain("sem_lactose");
    expect(tags).not.toContain("vegetariano");
    expect(computeRecipeTags({ ingredients: vitamina.ingredients, prepMinutes: 5 })).toContain("rapido");
  });
});

describe("substituições seguras", () => {
  it("remove opções com alérgeno do atleta ou fora do padrão alimentar", async () => {
    const { safeSubstitutions } = await import("@/lib/nutrition/engine");
    const subs = [
      { ingredient: "Leite", options: ["Bebida vegetal", "Água + 1 colher de pasta de amendoim", "Iogurte + água"] },
      { ingredient: "Carne moída", options: ["Frango moído", "Lentilha"] },
      { ingredient: "Mel", options: ["Pasta de amendoim"] },
    ];
    expect(safeSubstitutions(subs, { allergies: ["amendoim"], dietaryPattern: "vegetariano" })).toEqual([
      { ingredient: "Leite", options: ["Bebida vegetal", "Iogurte + água"] },
      { ingredient: "Carne moída", options: ["Lentilha"] },
    ]);
  });

  it("um padrão alimentar que o app não conhece vale como o mais restrito", async () => {
    const { safeSubstitutions } = await import("@/lib/nutrition/engine");
    const trocas = [{ ingredient: "Frango", options: ["carne moída", "atum", "ovos", "grão-de-bico"] }];
    expect(safeSubstitutions(trocas, { allergies: [], dietaryPattern: "outro" })).toEqual(safeSubstitutions(trocas, { allergies: [], dietaryPattern: "vegano" }));
    expect(safeSubstitutions(trocas, { allergies: [], dietaryPattern: "vegano" })).toEqual([{ ingredient: "Frango", options: ["grão-de-bico"] }]);
  });

  it("dicas de substituição na avaliação também são filtradas", () => {
    const r = evaluateRecipe(
      { ...vitamina, substitutions: [{ ingredient: "Aveia", options: ["Granola", "Amendoim triturado"] }] },
      new Set(["banana", "leite"]),
      profile({ allergies: ["gluten"] }),
    );
    // receita bloqueada por glúten (aveia), mas as dicas nunca trazem alérgenos
    expect(r.substitutionHints.flatMap((s) => s.options)).not.toContain("Granola");
  });
});
