import { describe, expect, it } from "vitest";
import { detectAllergensInText, isDietCompatible, normalizeText, resolveIngredientKey } from "@/lib/nutrition/ingredients";

describe("ingredientes", () => {
  it("normaliza texto (acentos, pontuação, caixa)", () => {
    expect(normalizeText("  Pão-Francês, AÇÚCAR!  ")).toBe("pao frances acucar");
  });

  it("reconhece ingredientes por sinônimos, plural e frases longas", () => {
    expect(resolveIngredientKey("Peito de frango desfiado")).toBe("frango");
    expect(resolveIngredientKey("ovos")).toBe("ovo");
    expect(resolveIngredientKey("Bananas")).toBe("banana");
    expect(resolveIngredientKey("aveia em flocos finos")).toBe("aveia");
    expect(resolveIngredientKey("xyz desconhecido")).toBeNull();
  });

  it("detecta alérgenos em texto livre, inclusive no plural", () => {
    expect(detectAllergensInText("2 pães franceses")).toContain("gluten");
    expect(detectAllergensInText("Camarões ao alho")).toContain("frutos_do_mar");
    expect(detectAllergensInText("amêndoas laminadas")).toContain("castanhas");
    expect(detectAllergensInText("ovos mexidos")).toContain("ovo");
    expect(detectAllergensInText("pasta de amendoim")).toContain("amendoim");
    expect(detectAllergensInText("salada de folhas com tomate")).toEqual([]);
  });

  it("'sem lactose' não remove a proteína do leite; 'sem glúten' anula glúten", () => {
    const milk = detectAllergensInText("leite sem lactose");
    expect(milk).toContain("leite");
    expect(milk).not.toContain("lactose");
    expect(detectAllergensInText("pão sem glúten")).not.toContain("gluten");
  });

  it("confere padrão alimentar", () => {
    expect(isDietCompatible(["frango", "arroz"], "onivoro")).toBe(true);
    expect(isDietCompatible(["frango"], "pescetariano")).toBe(false);
    expect(isDietCompatible(["ovo", "leite"], "vegetariano")).toBe(true);
    expect(isDietCompatible(["ovo"], "vegano")).toBe(false);
    expect(isDietCompatible(["banana", "aveia"], "vegano")).toBe(true);
  });
});

describe("alternativas de origem vegetal", () => {
  it("leite de coco e bebidas vegetais não contam como laticínio", () => {
    expect(detectAllergensInText("leite de coco")).toEqual([]);
    const almond = detectAllergensInText("leite de amêndoas");
    expect(almond).toContain("castanhas");
    expect(almond).not.toContain("leite");
    expect(detectAllergensInText("queijo vegano")).not.toContain("leite");
    expect(detectAllergensInText("leite de vaca")).toContain("leite");
  });

  it("o catálogo reconhece as versões vegetais pela frase mais longa", () => {
    expect(resolveIngredientKey("Leite de coco")).toBe("leite_de_coco");
    expect(resolveIngredientKey("leite de aveia")).toBe("bebida_de_aveia");
    expect(resolveIngredientKey("carne de soja")).toBe("proteina_de_soja");
    expect(resolveIngredientKey("leite integral")).toBe("leite");
  });

  it("textMentions ignora a palavra só quando o qualificador vegetal vem logo depois", async () => {
    const { textMentions } = await import("@/lib/nutrition/ingredients");
    expect(textMentions("hambúrguer vegetal", ["hamburguer"], { skipPlantBased: true })).toBe(false);
    expect(textMentions("frango ao molho de soja", ["frango"], { skipPlantBased: true })).toBe(true);
    expect(textMentions("pães", ["pao"])).toBe(true);
  });

  it("a resposta não depende de quantas vezes nem em que ordem as listas foram usadas", async () => {
    const { textMentions, PLANT_QUALIFIERS } = await import("@/lib/nutrition/ingredients");
    const milk = ["leite", "queijo"];
    const texts = ["leite", "Leites", "queijo vegano", "leite de coco e queijo minas", "queijo de castanha", "papel-manteiga", ""];
    const answers = () => texts.map((t) => [textMentions(t, milk), textMentions(t, milk, { skipPlantBased: true }), detectAllergensInText(t)]);
    const first = answers();
    expect(first.map(([cites, animal]) => [cites, animal])).toEqual([[true, true], [true, true], [true, false], [true, true], [true, false], [false, false], [false, false]]);
    // Outra lista no meio e as mesmas palavras em outra lista: nada muda.
    expect(textMentions("ovos com leite", ["ovo"])).toBe(true);
    expect(textMentions("queijo", [...milk])).toBe(true);
    for (const q of PLANT_QUALIFIERS) expect(textMentions(`leite ${q}`, milk, { skipPlantBased: true }), q).toBe(false);
    expect(answers()).toEqual(first);
  });
});
