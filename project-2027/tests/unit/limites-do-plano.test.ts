import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

const { textWeight } = await import("@/lib/action-quota");
const { AiMessageError, aiErrorMessage } = await import("@/lib/ai/errors");
const { AiQuotaError } = await import("@/lib/ai/quota");
const { recordsOnHold } = await import("@/lib/env");

afterEach(() => vi.unstubAllEnvs());

describe("textos longos no teto diário", () => {
  it("até 1.000 bytes não pesam; depois, 1 a cada 1.000", () => {
    expect(textWeight("a".repeat(999))).toBe(0);
    expect(textWeight("a".repeat(5000))).toBe(5);
    expect(textWeight("a".repeat(600), null, undefined, "b".repeat(600))).toBe(1);
    // O que ocupa espaço no banco são os bytes: emoji e acentos contam mais.
    expect(textWeight("😀".repeat(500))).toBe(2);
  });
});

describe("mensagens de erro da IA", () => {
  it("só mostra o que foi escrito para a pessoa; o resto fica no registro", () => {
    expect(aiErrorMessage(new AiMessageError("Limite de uso da IA atingido."), "Tente depois.")).toBe("Limite de uso da IA atingido.");
    expect(aiErrorMessage(new AiQuotaError("usuario", "Você usou a cota de hoje."), "Tente depois.")).toBe("Você usou a cota de hoje.");
    expect(aiErrorMessage(new Error('Failed query: insert into "x"\nparams: pessoa@exemplo.com'), "Tente depois.")).toBe("Tente depois.");
    expect(aiErrorMessage("texto solto", "Tente depois.")).toBe("Tente depois.");
  });
});

describe("preservação de registros", () => {
  it("vale até o fim do dia indicado; valor fora do formato também preserva", () => {
    const noon = new Date("2027-01-21T12:00:00Z");
    expect(recordsOnHold(noon)).toBe(false);
    for (const [value, held] of [["2027-01-21", true], ["2027-06-30", true], ["2027-01-20", false], ["sim", true], ["30/06/2027", true]] as const) {
      vi.stubEnv("RETENTION_HOLD_UNTIL", value);
      expect(recordsOnHold(noon), value).toBe(held);
    }
  });
});
