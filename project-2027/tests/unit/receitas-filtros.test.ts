import { describe, expect, it } from "vitest";
import { COST_LABEL, ingredientCostTier, recipeCostTier } from "@/lib/nutrition/cost";
import { COMMON_DISLIKES, COMMON_LIKES } from "@/lib/nutrition/food-options";
import { resolveIngredientKey } from "@/lib/nutrition/ingredients";
import { RECIPE_LIBRARY } from "@/lib/nutrition/recipe-library";
import {
  activeFilterPills,
  isNoCook,
  matchesRecipeFilters,
  PAGE_SIZE,
  parseRecipeFilters,
  recipeFiltersHref,
  sheetFilterCount,
} from "@/lib/nutrition/recipe-filters";
import { recipeVisual } from "@/lib/nutrition/visual";

const ing = (key: string, optional = false) => ({ key, name: key.replace(/_/g, " "), ...(optional ? { optional: true } : {}) });
const bySlug = (slug: string) => {
  const r = RECIPE_LIBRARY.find((x) => x.slug === slug);
  if (!r) throw new Error(`receita ${slug} não existe`);
  return r;
};

describe("custo estimado", () => {
  it("vem do ingrediente principal mais caro; temperos e opcionais não contam", () => {
    expect(recipeCostTier({ ingredients: [ing("arroz"), ing("feijao"), ing("alho"), ing("azeite")] })).toBe(1);
    expect(recipeCostTier({ ingredients: [ing("frango"), ing("batata_doce")] })).toBe(1);
    expect(recipeCostTier({ ingredients: [ing("arroz"), ing("queijo")] })).toBe(2);
    expect(recipeCostTier({ ingredients: [ing("peixe"), ing("arroz")] })).toBe(3);
    expect(recipeCostTier({ ingredients: [ing("ovo"), ing("castanhas", true)] })).toBe(1);
    expect(recipeCostTier({ ingredients: [ing("sal"), ing("agua")] })).toBeNull();
    // Ingrediente fora do catálogo (receita própria) fica na faixa média, sem inventar preço.
    expect(ingredientCostTier("x_queijo_brie")).toBe(2);
    expect(COST_LABEL[1]).toBe("Custo baixo");
  });

  it("a biblioteca tem receitas baratas para todas as refeições", () => {
    for (const slot of ["cafe_da_manha", "almoco", "jantar", "lanche_tarde", "ceia", "pos_treino"]) {
      const cheap = RECIPE_LIBRARY.filter((r) => r.slots.includes(slot as never) && recipeCostTier(r) === 1);
      expect(cheap.length, slot).toBeGreaterThanOrEqual(8);
    }
  });
});

describe("filtros da lista de receitas", () => {
  it("lê a URL com limites e aceita os links antigos", () => {
    expect(parseRecipeFilters({})).toEqual({ refeicao: undefined, q: undefined, tempo: undefined, custo: undefined, com: undefined, sem: undefined, n: PAGE_SIZE });
    const f = parseRecipeFilters({ refeicao: "almoco", tempo: "20", custo: "1", com: " frango ", vegano: "1", n: "48", favoritas: "0" });
    expect(f).toMatchObject({ refeicao: "almoco", tempo: 20, custo: 1, com: "frango", vegano: true, n: 48 });
    expect(f.favoritas).toBeUndefined();
    expect(parseRecipeFilters({ rapidas: "1", acessivel: "1" })).toMatchObject({ tempo: 15, custo: 1 });
    expect(parseRecipeFilters({ refeicao: "brunch", tempo: "7", custo: "3", n: "99999" })).toMatchObject({ refeicao: undefined, tempo: undefined, custo: undefined, n: 400 });
    expect(parseRecipeFilters({ n: "-5" }).n).toBe(PAGE_SIZE);
  });

  it("monta links que preservam os outros filtros e voltam à primeira página", () => {
    const f = parseRecipeFilters({ refeicao: "jantar", tempo: "30", semgluten: "1", n: "72" });
    expect(recipeFiltersHref(f)).toBe("/nutricao/receitas?refeicao=jantar&tempo=30&semgluten=1&n=72");
    const pills = activeFilterPills(f);
    expect(pills.map((p) => p.label)).toEqual(["Até 30 min", "Sem glúten"]);
    expect(pills[0]!.href).toBe("/nutricao/receitas?refeicao=jantar&semgluten=1");
    expect(sheetFilterCount(f)).toBe(2);
    expect(recipeFiltersHref(parseRecipeFilters({}))).toBe("/nutricao/receitas");
  });

  it("tempo, custo, ingredientes e preferências filtram de verdade", () => {
    const all = (q: Record<string, string>) => RECIPE_LIBRARY.filter((r) => matchesRecipeFilters(r, parseRecipeFilters(q)));
    for (const r of all({ tempo: "10" })) expect(r.prepMinutes).toBeLessThanOrEqual(10);
    for (const r of all({ custo: "1" })) expect(recipeCostTier(r)).toBe(1);
    const withChicken = all({ com: "frango" });
    expect(withChicken.length).toBeGreaterThan(15);
    for (const r of withChicken) expect(r.ingredients.some((i) => i.key === "frango")).toBe(true);
    for (const r of all({ sem: "cebola, tomate" })) expect(r.ingredients.filter((i) => !i.optional).some((i) => i.key === "cebola" || i.key === "tomate")).toBe(false);
    for (const r of all({ vegano: "1" })) expect(r.ingredients.filter((i) => !i.optional).some((i) => ["ovo", "leite", "frango", "queijo", "mel"].includes(i.key))).toBe(false);
    expect(all({ proteina: "1", refeicao: "cafe_da_manha" }).length).toBeGreaterThan(15);
    expect(all({ q: "cuscuz" }).every((r) => /cuscuz/i.test(`${r.title} ${r.description} ${r.ingredients.map((i) => i.name).join(" ")}`))).toBe(true);
  });

  it("'sem fogão' reconhece receitas que não vão ao fogo, forno ou micro-ondas", () => {
    expect(isNoCook(bySlug("iogurte-com-morango-e-chia"))).toBe(true);
    expect(isNoCook(bySlug("vinagrete-de-tomate-e-milho"))).toBe(true);
    expect(isNoCook(bySlug("batata-doce-com-ovos-mexidos"))).toBe(false);
    expect(isNoCook(bySlug("legumes-assados-com-ervas"))).toBe(false);
    expect(RECIPE_LIBRARY.filter(isNoCook).length).toBeGreaterThanOrEqual(25);
  });
});

describe("preferências de alimentos", () => {
  it("todas as etiquetas de 'não gosto' e 'favoritos' existem no catálogo, sem repetição", () => {
    for (const list of [COMMON_DISLIKES, COMMON_LIKES]) {
      expect(new Set(list).size).toBe(list.length);
      for (const item of list) expect(resolveIngredientKey(item), item).toBeTruthy();
    }
  });
});

describe("visual das receitas", () => {
  it("escolhe o ícone pelo prato principal do título", () => {
    const v = (title: string, slots = ["almoco"], keys: string[] = []) => recipeVisual({ title, slots, ingredients: keys.map((k) => ing(k)) });
    expect(v("Maçã com pasta de amendoim e aveia").icon).toBe("apple");
    expect(v("Wrap de frango com cenoura e folhas").icon).toBe("sandwich");
    expect(v("Batata-doce com ovos mexidos").icon).toBe("vegetable");
    expect(v("Sorvete de banana congelada").icon).toBe("ice-cream");
    expect(v("Estrogonofe de frango").icon).toBe("pot");
    expect(v("Prato da casa", ["jantar"], ["sardinha", "arroz"]).icon).toBe("fish");
    expect(v("Café da manhã reforçado", ["cafe_da_manha"]).tone).toBe("warm");
    expect(v("Lanche", ["pos_treino"]).tone).toBe("cool");
  });

  it("quase toda receita da biblioteca tem um ícone específico", () => {
    const generic = RECIPE_LIBRARY.filter((r) => recipeVisual(r).icon === "dish");
    expect(generic.length).toBeLessThanOrEqual(3);
  });
});
