import { describe, expect, it } from "vitest";
import { clampServings, formatClock, formatHousehold, scaleQuantity, stepTimers } from "@/lib/nutrition/portions";

describe("porções automáticas", () => {
  it("medidas caseiras viram frações comuns, com singular e plural certos", () => {
    expect(scaleQuantity("1 xícara", 2)).toBe("2 xícaras");
    expect(scaleQuantity("1/2 xícara", 2)).toBe("1 xícara");
    expect(scaleQuantity("1/2 unidade", 3)).toBe("1 e 1/2 unidade");
    expect(scaleQuantity("2 colheres de sopa", 0.5)).toBe("1 colher de sopa");
    expect(scaleQuantity("3 colheres de sopa", 0.5)).toBe("1 e 1/2 colher de sopa");
    expect(scaleQuantity("1 xícara e meia", 2)).toBe("3 xícaras");
    expect(scaleQuantity("1 e 1/2 xícara", 2)).toBe("3 xícaras");
    expect(scaleQuantity("1 a 2 unidades", 2)).toBe("2 a 4 unidades");
    expect(scaleQuantity("2 dentes", 0.5)).toBe("1 dente");
    expect(scaleQuantity("1/3 de xícara", 3)).toBe("1 xícara");
    expect(scaleQuantity("1/3 de xícara", 2)).toBe("2/3 de xícara");
    expect(scaleQuantity("1 fatia grande", 2)).toBe("2 fatias grandes");
    expect(scaleQuantity("2 pedaços médios", 0.5)).toBe("1 pedaço médio");
    expect(scaleQuantity("500 g", 3)).toBe("1,5 kg");
    expect(scaleQuantity("400 ml", 3)).toBe("1,2 L");
    expect(scaleQuantity("2 fatias ou 1 unidade", 2)).toBe("4 fatias ou 2 unidades");
  });

  it("gramas e mililitros arredondados sem frações", () => {
    expect(scaleQuantity("300 g", 1.5)).toBe("450 g");
    expect(scaleQuantity("250 g", 1 / 3)).toBe("85 g");
    expect(scaleQuantity("200 ml", 0.25)).toBe("50 ml");
    expect(scaleQuantity("1 pote (170 g)", 2)).toBe("2 potes (340 g)");
  });

  it("quantidades sem número exato não mudam", () => {
    for (const q of ["a gosto", "algumas gotas", "1 fio", "1 pitada", "1 punhado"]) expect(scaleQuantity(q, 3)).toBe(q);
    expect(scaleQuantity("1 xícara", 1)).toBe("1 xícara");
    expect(formatHousehold(0.1)).toBe("1/4");
    expect(formatHousehold(2.9)).toBe("3");
    expect(clampServings("4", 2)).toBe(4);
    expect(clampServings("40", 2)).toBe(2);
    expect(clampServings("abc", 1)).toBe(1);
  });
});

describe("modo de preparo", () => {
  it("encontra os tempos dos passos para os cronômetros", () => {
    expect(stepTimers("Cozinhe por 10 a 12 minutos, mexendo.")).toEqual([{ seconds: 600, label: "10–12 min" }]);
    expect(stepTimers("Asse por 1 hora e deixe descansar 5 min.")).toEqual([
      { seconds: 3600, label: "1 h" },
      { seconds: 300, label: "5 min" },
    ]);
    expect(stepTimers("Bata por 30 segundos.")).toEqual([{ seconds: 30, label: "30 s" }]);
    expect(stepTimers("Misture 2 ovos com 1 xícara de leite.")).toEqual([]);
    expect(formatClock(605)).toBe("10:05");
    expect(formatClock(3725)).toBe("1:02:05");
  });

});
