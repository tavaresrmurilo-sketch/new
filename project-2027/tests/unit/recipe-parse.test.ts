import { describe, expect, it } from "vitest";
import { parseIngredientLine, parseSteps } from "@/lib/nutrition/recipe-parse";

describe("leitura de receitas digitadas", () => {
  it("separa nome e quantidade e marca opcionais", () => {
    expect(parseIngredientLine("- Banana - 2 unidades")).toEqual({ key: "banana", name: "Banana", quantity: "2 unidades" });
    expect(parseIngredientLine("canela (opcional)")).toMatchObject({ name: "Canela", optional: true });
    expect(parseIngredientLine("   ")).toBeNull();
  });

  it("ingrediente fora do catálogo ganha chave própria", () => {
    expect(parseIngredientLine("Molho especial da vó")?.key).toMatch(/^x_molho_especial/);
  });

  it("remove numeração dos passos", () => {
    expect(parseSteps("1. Bata tudo\n2) Sirva gelado\n\n")).toEqual(["Bata tudo", "Sirva gelado"]);
  });
});
