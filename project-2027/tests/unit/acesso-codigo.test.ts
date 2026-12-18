import { describe, expect, it } from "vitest";
import { CODE_MAX_ATTEMPTS, CODE_TTL_MS, generateCode, normalizeCode } from "@/lib/auth/code-rules";
import { nameFromEmail, parseBody, starterWaterGoal } from "@/lib/auth/signup-rules";

describe("código de acesso", () => {
  it("6 dígitos, sorteados (com zeros à esquerda), válido por 10 minutos e no máximo 5 tentativas", () => {
    const codes = new Set(Array.from({ length: 200 }, generateCode));
    for (const c of codes) expect(c).toMatch(/^\d{6}$/);
    expect(codes.size).toBeGreaterThan(190);
    expect(CODE_TTL_MS).toBe(10 * 60_000);
    expect(CODE_MAX_ATTEMPTS).toBe(5);
  });

  it("aceita o código digitado com espaço ou hífen e recusa o resto", () => {
    expect(normalizeCode("123456")).toBe("123456");
    expect(normalizeCode("123 456")).toBe("123456");
    expect(normalizeCode("123-456")).toBe("123456");
    expect(normalizeCode("12345")).toBeNull();
    expect(normalizeCode("1234567")).toBeNull();
    expect(normalizeCode("12a456")).toBeNull();
    expect(normalizeCode(123456)).toBeNull();
    expect(normalizeCode(null)).toBeNull();
  });
});

describe("cadastro curto", () => {
  it("nome inicial vem do e-mail e pode ser trocado depois", () => {
    expect(nameFromEmail("ana.souza@gmail.com")).toBe("Ana");
    expect(nameFromEmail("JOAO_silva22@x.com")).toBe("Joao");
    expect(nameFromEmail("ze@x.com")).toBe("Ze");
    expect(nameFromEmail("123456@x.com")).toBe("123456");
  });

  it("peso e altura são opcionais, com faixas seguras e vírgula aceita", () => {
    expect(parseBody("", "")).toEqual({ weightKg: null, heightCm: null });
    expect(parseBody(null, undefined)).toEqual({ weightKg: null, heightCm: null });
    expect(parseBody("70,5", "172")).toEqual({ weightKg: 70.5, heightCm: 172 });
    expect(parseBody("15", "")).toMatchObject({ error: expect.stringMatching(/peso/) });
    expect(parseBody("", "300")).toMatchObject({ error: expect.stringMatching(/altura/) });
    expect(parseBody("abc", "")).toMatchObject({ error: expect.any(String) });
  });

  it("meta de água: adulto com peso usa 35 ml/kg (1,5 a 4 L); menor ignora o peso", () => {
    expect(starterWaterGoal(30, 70)).toBe(2500);
    expect(starterWaterGoal(30, 72.5)).toBe(2500);
    expect(starterWaterGoal(30, 80)).toBe(2800);
    for (const kg of [45, 52.3, 61, 77.7, 95, 120]) expect(starterWaterGoal(30, kg) % 100).toBe(0);
    expect(starterWaterGoal(30, 30)).toBe(1500);
    expect(starterWaterGoal(30, 150)).toBe(4000);
    expect(starterWaterGoal(30, null)).toBe(2500);
    expect(starterWaterGoal(15, 90)).toBe(2000);
    expect(starterWaterGoal(15, null)).toBe(2000);
  });
});
