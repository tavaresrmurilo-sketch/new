import { describe, expect, it } from "vitest";
import { parseImageDataUrl, sanitizePhotoFoods } from "@/lib/ai/food-photo";
import { goalStreak, parseVoiceWater, sanitizeContainers, waterGoalRange, DEFAULT_WATER_CONTAINERS } from "@/lib/hydration";
import { isBudgetFriendly } from "@/lib/nutrition/engine";
import { foodGroupOf, formatNutrient, getFood, scaleNutrients, searchFoods, sumNutrients } from "@/lib/nutrition/foods";
import { cleanBarcode, isValidGtin, parseOffProduct } from "@/lib/nutrition/off";
import { TACO_FOODS } from "@/lib/nutrition/taco-data";

describe("TACO: dados e busca", () => {
  it("tem os 597 alimentos com os valores impressos na tabela", () => {
    expect(TACO_FOODS).toHaveLength(597);
    const rice = getFood(3)!;
    expect(rice).toMatchObject({ name: "Arroz, tipo 1, cozido", category: "Cereais e derivados" });
    expect(rice.per100).toMatchObject({ kcal: 128, proteinG: 2.5, carbsG: 28.1, fiberG: 1.6 });
    expect(getFood(561)!.per100.kcal).toBe(76); // feijão carioca cozido
    expect(getFood(458)!.per100.kcal).toBeNull(); // leite integral: a TACO não publica a energia
    expect(rice.measures.find((m) => m.label === "colher de sopa")?.grams).toBe(25);
    expect(getFood(99999)).toBeNull();
  });

  it("busca sem acento, por começo de palavra e por nomes regionais", () => {
    expect(searchFoods("arroz cozido")[0]?.name).toMatch(/^Arroz, /);
    expect(searchFoods("arroz cozido").map((f) => f.tacoId)).toContain(3);
    expect(searchFoods("feijao carioca").map((f) => f.tacoId)).toContain(561);
    expect(searchFoods("FEIJÃO carioca coz").map((f) => f.tacoId)).toContain(561);
    expect(searchFoods("aipim").some((f) => f.name.startsWith("Mandioca"))).toBe(true);
    expect(searchFoods("banana prata")[0]?.tacoId).toBe(182);
    expect(searchFoods("")).toEqual([]);
    expect(searchFoods("de da do")).toEqual([]);
    expect(searchFoods("xyzwq")).toEqual([]);
  });

  it("calcula a porção e soma avisando quando falta dado (nunca trata ausência como zero)", () => {
    const portion = scaleNutrients(getFood(3)!.per100, 150);
    expect(portion.kcal).toBe(192);
    expect(portion.proteinG).toBe(3.75);
    const milk = scaleNutrients(getFood(458)!.per100, 200);
    expect(milk.kcal).toBeNull();
    const sum = sumNutrients([portion, milk]);
    expect(sum.totals.kcal).toBe(192);
    expect(sum.incomplete).toContain("kcal");
    expect(sumNutrients([{ kcal: "Tr", proteinG: 1 }]).totals).toMatchObject({ kcal: 0, proteinG: 1 });
    expect(formatNutrient("kcal", 191.6)).toBe("192 kcal");
    expect(formatNutrient("proteinG", 2.5)).toBe("2,5 g");
    expect(formatNutrient("fiberG", "Tr")).toBe("traços");
    expect(formatNutrient("fiberG", null)).toBe("sem dado");
  });

  it("agrupa as categorias da TACO em grupos simples (variedade para menores)", () => {
    expect(foodGroupOf("Frutas e derivados")).toBe("frutas");
    expect(foodGroupOf("Pescados e frutos do mar")).toBe("proteinas");
    expect(foodGroupOf("Produtos açucarados")).toBe("outros");
  });
});

describe("código de barras (Open Food Facts)", () => {
  it("valida GTIN pelo dígito verificador", () => {
    expect(isValidGtin("4006381333931")).toBe(true); // EAN-13
    expect(isValidGtin("96385074")).toBe(true); // EAN-8
    expect(isValidGtin("036000291452")).toBe(true); // UPC-A
    expect(isValidGtin("4006381333932")).toBe(false);
    expect(isValidGtin("12345")).toBe(false);
    expect(isValidGtin("abc")).toBe(false);
    expect(cleanBarcode(" 400-6381 333931 ")).toBe("4006381333931");
  });

  it("lê o produto da API, converte kJ e sal, e recusa respostas sem produto", () => {
    const product = parseOffProduct("4006381333931", {
      status: 1,
      product: {
        product_name_pt: "Iogurte natural",
        product_name: "Natural yogurt",
        brands: "Marca A, Marca B",
        quantity: "170 g",
        serving_quantity: "170",
        nutriments: { "energy-kj_100g": 251, proteins_100g: 3.6, carbohydrates_100g: "5,2", fat_100g: 3, salt_100g: 0.125 },
      },
    });
    expect(product).toMatchObject({ name: "Iogurte natural", brand: "Marca A", quantity: "170 g", servingG: 170 });
    expect(product!.per100).toMatchObject({ kcal: 60, proteinG: 3.6, carbsG: 5.2, fatG: 3, sodiumMg: 50, fiberG: null });
    expect(parseOffProduct("4006381333931", { status: 0 })).toBeNull();
    expect(parseOffProduct("4006381333931", { status: 1, product: { nutriments: {} } })).toBeNull();
    expect(parseOffProduct("4006381333931", null)).toBeNull();
  });
});

describe("hidratação", () => {
  it("meta segura conforme a idade", () => {
    expect(waterGoalRange(30)).toEqual({ min: 1000, max: 4000 });
    expect(waterGoalRange(15)).toEqual({ min: 1000, max: 3000 });
    expect(waterGoalRange(null)).toEqual({ min: 1000, max: 3000 });
  });

  it("recipientes válidos, sem repetição e no máximo 6", () => {
    expect(sanitizeContainers([{ label: " Copo ", ml: "200" }, { label: "copo", ml: 300 }, { label: "", ml: 100 }, { label: "Gota", ml: 10 }, { label: "Galão", ml: 5000 }])).toEqual([{ label: "Copo", ml: 200 }]);
    const many = Array.from({ length: 9 }, (_, i) => ({ label: `R${i}`, ml: 100 + i }));
    expect(sanitizeContainers(many)).toHaveLength(6);
  });

  it("entende frases faladas com ml, litros e recipientes", () => {
    const c = DEFAULT_WATER_CONTAINERS;
    expect(parseVoiceWater("300 ml", c)).toBe(300);
    expect(parseVoiceWater("bebi 250 mililitros", c)).toBe(250);
    expect(parseVoiceWater("meio litro", c)).toBe(500);
    expect(parseVoiceWater("1,5 litro", c)).toBe(1500);
    expect(parseVoiceWater("um litro e meio", c)).toBe(1500);
    expect(parseVoiceWater("dois copos", c)).toBe(400);
    expect(parseVoiceWater("tomei uma garrafa", c)).toBe(500);
    expect(parseVoiceWater("Caneca", c)).toBe(300);
    expect(parseVoiceWater("10 litros", c)).toBeNull();
    expect(parseVoiceWater("bom dia", c)).toBeNull();
    expect(parseVoiceWater("uma xícara", [...c, { label: "Xícara", ml: 150 }])).toBe(150);
  });

  it("sequência de dias com a meta batida (hoje ainda pode chegar lá)", () => {
    const days = ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"];
    const byDay = new Map([
      ["2026-12-09", 2100],
      ["2026-12-10", 2500],
      ["2026-12-11", 2000],
      ["2026-12-12", 600],
    ]);
    expect(goalStreak(byDay, 2000, days)).toBe(3);
    byDay.set("2026-12-12", 2200);
    expect(goalStreak(byDay, 2000, days)).toBe(4);
  });
});

describe("alimentos por foto (IA)", () => {
  it("aceita só imagens JPEG, PNG ou WebP em data URL de tamanho razoável", () => {
    expect(parseImageDataUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toEqual({ mediaType: "image/jpeg", data: "/9j/4AAQSkZJRg==" });
    expect(parseImageDataUrl("data:image/gif;base64,R0lGOD==")).toBeNull();
    expect(parseImageDataUrl("https://exemplo.com/foto.jpg")).toBeNull();
    expect(parseImageDataUrl(`data:image/png;base64,${"A".repeat(2_100_000)}`)).toBeNull();
  });

  it("limpa a resposta do modelo: porções entre 1 g e 1,5 kg, nomes curtos, até 12 itens", () => {
    const foods = sanitizePhotoFoods({
      foods: [
        { name: "  Arroz   tipo 1 cozido ", grams: 150.4, confidence: "alta" },
        { name: "x", grams: 10, confidence: "baixa" },
        { name: "Feijão", grams: 99999, confidence: "media" },
        ...Array.from({ length: 15 }, (_, i) => ({ name: `Item ${i}`, grams: 10, confidence: "baixa" as const })),
      ],
      note: "",
    });
    expect(foods[0]).toEqual({ name: "Arroz tipo 1 cozido", grams: 150, confidence: "alta" });
    expect(foods[1]).toEqual({ name: "Feijão", grams: 1500, confidence: "media" });
    expect(foods).toHaveLength(12);
    expect(sanitizePhotoFoods({ nada: true })).toEqual([]);
  });
});

describe("receitas acessíveis", () => {
  const ing = (key: string, optional = false) => ({ key, name: key, optional });
  it("só com ingredientes básicos e baratos (temperos não contam)", () => {
    expect(isBudgetFriendly({ ingredients: [ing("arroz"), ing("feijao"), ing("alho"), ing("sal"), ing("azeite")] })).toBe(true);
    expect(isBudgetFriendly({ ingredients: [ing("arroz"), ing("queijo")] })).toBe(false);
    expect(isBudgetFriendly({ ingredients: [ing("ovo"), ing("castanhas", true)] })).toBe(true);
    expect(isBudgetFriendly({ ingredients: [ing("sal"), ing("agua")] })).toBe(false);
  });
});
