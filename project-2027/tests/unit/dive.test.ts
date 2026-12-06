import { describe, expect, it } from "vitest";
import { computeDiveTotal, formatScore, isValidDiveCode, isValidJudgeScore, parseDiveCode } from "@/lib/sports/dive";

describe("códigos de salto", () => {
  it("interpreta grupos, mortais, parafusos e posição", () => {
    expect(parseDiveCode("105b")?.description).toBe("Frente · 2½ mortais · carpado");
    expect(parseDiveCode("5132D")?.description).toMatch(/1½ mortal · 1 parafuso · livre/);
    expect(parseDiveCode("612B")?.description).toMatch(/^Equilíbrio de frente/);
    expect(parseDiveCode("101 A")?.code).toBe("101A");
  });

  it("recusa códigos inválidos", () => {
    expect(isValidDiveCode("109")).toBe(false);
    expect(isValidDiveCode("705C")).toBe(false);
    expect(isValidDiveCode("5132E")).toBe(false);
    expect(parseDiveCode("abc")).toBeNull();
  });
});

describe("nota do salto", () => {
  it("3 árbitros: soma todas as notas × grau de dificuldade", () => {
    expect(computeDiveTotal([6, 6.5, 7], 2.0)?.total).toBe(39);
  });

  it("5 árbitros: descarta maior e menor", () => {
    const r = computeDiveTotal([5, 6, 6.5, 7, 8.5], 2.4)!;
    expect(r.kept).toEqual([6, 6.5, 7]);
    expect(r.dropped).toEqual([5, 8.5]);
    expect(r.total).toBe(46.8);
  });

  it("7 árbitros: descarta as duas maiores e as duas menores", () => {
    const r = computeDiveTotal([4, 5, 6, 6, 6.5, 7, 9], 3.0)!;
    expect(r.kept).toEqual([6, 6, 6.5]);
    expect(r.total).toBe(55.5);
  });

  it("valida notas (0 a 10, de meio em meio ponto), quantidade de árbitros e GD", () => {
    expect(isValidJudgeScore(7.5)).toBe(true);
    expect(isValidJudgeScore(7.3)).toBe(false);
    expect(isValidJudgeScore(10.5)).toBe(false);
    expect(computeDiveTotal([6, 7], 2)).toBeNull();
    expect(computeDiveTotal([6, 7, 7.3], 2)).toBeNull();
    expect(computeDiveTotal([6, 7, 7], 0.5)).toBeNull();
  });

  it("formata a nota em pt-BR", () => {
    expect(formatScore(46.8)).toBe("46,80");
    expect(formatScore(null)).toBe("—");
  });
});
