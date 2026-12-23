import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

const { activeSeconds, computeUsageFrom } = await import("@/lib/admin/compute");
const { textWeight } = await import("@/lib/action-quota");
const { AiMessageError, aiErrorMessage } = await import("@/lib/ai/errors");
const { AiQuotaError } = await import("@/lib/ai/quota");
const { recordsOnHold } = await import("@/lib/env");

afterEach(() => vi.unstubAllEnvs());

const at = (time: string) => new Date(`2026-12-10T${time}Z`);

describe("tempo de uso do banco", () => {
  it("banco que não parou conta o intervalo todo", () => {
    expect(activeSeconds({ at: at("10:00:00"), upSince: at("08:00:00") }, { at: at("10:15:00"), upSince: at("08:00:00") })).toBe(900);
  });

  it("banco que dormiu conta a espera de 5 minutos e o tempo desde que acordou", () => {
    // Visto às 10:00, suspendeu às 10:05 e voltou às 10:14.
    expect(activeSeconds({ at: at("10:00:00"), upSince: at("09:59:50") }, { at: at("10:15:00"), upSince: at("10:14:00") })).toBe(300 + 60);
    // Voltou antes de completar os 5 minutos (reinício): só o tempo que passou.
    expect(activeSeconds({ at: at("10:00:00"), upSince: at("09:00:00") }, { at: at("10:15:00"), upSince: at("10:02:00") })).toBe(120 + 780);
  });

  it("primeira medição e relógio para trás não contam nada", () => {
    expect(activeSeconds(null, { at: at("10:15:00"), upSince: at("08:00:00") })).toBe(0);
    expect(activeSeconds({ at: at("10:15:00"), upSince: at("08:00:00") }, { at: at("10:00:00"), upSince: at("08:00:00") })).toBe(0);
  });

  it("horas do mês, parte do limite e projeção até o fim do mês", () => {
    // 240 h ligado a 0,25 CU = 60 CU-horas; dezembro tem 31 dias.
    const usage = computeUsageFrom(240 * 3600, new Date("2026-12-16T12:00:00Z"));
    expect(usage).toMatchObject({ hours: 60, limit: 100, share: 0.6 });
    expect(usage.projected).toBeCloseTo(0.6 / (15.5 / 31), 5);
    // No primeiro dia, uma hora de uso não vira um alarme.
    expect(computeUsageFrom(3600, new Date("2026-12-01T01:00:00Z")).projected).toBeLessThan(0.05);
    vi.stubEnv("DATABASE_COMPUTE_HOURS", "300");
    expect(computeUsageFrom(240 * 3600, new Date("2026-12-16T12:00:00Z")).share).toBeCloseTo(0.2, 5);
  });
});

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
