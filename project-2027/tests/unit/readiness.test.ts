import { describe, expect, it } from "vitest";
import { computeReadiness } from "@/lib/recovery/readiness";

describe("prontidão do dia", () => {
  it("sem dados suficientes não inventa nota", () => {
    expect(computeReadiness({}).score).toBeNull();
    expect(computeReadiness({ mood: 4 }).score).toBeNull();
  });

  it("dia bom: sono de adolescente completo e check-in positivo", () => {
    const r = computeReadiness({ sleepMinutes: 540, sleepQuality: 5, energy: 5, soreness: 1, mood: 5, stress: 1 });
    expect(r.score).toBe(100);
    expect(r.level).toBe("alta");
    expect(r.recommendations[0]).toMatch(/Boa prontidão/);
  });

  it("dor limita a nota e recomenda não treinar e procurar profissional", () => {
    const r = computeReadiness({ sleepMinutes: 540, sleepQuality: 5, energy: 5, soreness: 1, mood: 5, stress: 1, pain: true });
    expect(r.score).toBe(40);
    expect(r.level).toBe("baixa");
    expect(r.painFlag).toBe(true);
    expect(r.recommendations[0]).toMatch(/Não treine com dor/);
  });

  it("menos de 8 h de sono gera recomendação específica", () => {
    const r = computeReadiness({ sleepMinutes: 360, energy: 3 });
    expect(r.recommendations.join(" ")).toMatch(/menos de 8 h/);
    expect(r.score).toBeLessThan(75);
  });
});
