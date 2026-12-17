import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

const { evaluateSignals } = await import("@/lib/admin/incidents");
const { isLockedFree, normalizeCouponCode } = await import("@/lib/monetization");

const calm = {
  errorsLastHour: 0,
  reminderRunMinutesAgo: 10,
  reminderLastStatus: "ok",
  schedulerExpected: true,
  pushSent24h: 100,
  pushFailed24h: 2,
  dbBytes: 50 * 1024 * 1024,
  emailConfigured: true,
  emailErrors24h: 0,
};

describe("monitoramento de incidentes", () => {
  it("tudo normal: nenhum incidente", () => {
    expect(evaluateSignals(calm)).toEqual([]);
  });

  it("cada sinal abre o seu tipo, com a gravidade certa", () => {
    const kinds = (s: Partial<typeof calm>) => evaluateSignals({ ...calm, ...s }).map((f) => `${f.kind}:${f.severity}`);
    expect(kinds({ errorsLastHour: 12 })).toEqual(["erros:aviso"]);
    expect(kinds({ errorsLastHour: 60 })).toEqual(["erros:grave"]);
    expect(kinds({ reminderRunMinutesAgo: 50 })).toEqual(["agendador:aviso"]);
    expect(kinds({ reminderRunMinutesAgo: 200 })).toEqual(["agendador:grave"]);
    expect(kinds({ reminderLastStatus: "erro" })).toEqual(["agendador:aviso"]);
    expect(kinds({ pushSent24h: 3, pushFailed24h: 15 })).toEqual(["push:aviso"]);
    expect(kinds({ dbBytes: 430 * 1024 * 1024 })).toEqual(["armazenamento:aviso"]);
    expect(kinds({ dbBytes: 500 * 1024 * 1024 })).toEqual(["armazenamento:grave"]);
    expect(kinds({ emailErrors24h: 6 })).toEqual(["email:aviso"]);
  });

  it("sem agendador configurado ou sem e-mail, esses sinais não contam", () => {
    expect(evaluateSignals({ ...calm, schedulerExpected: false, reminderRunMinutesAgo: 500 })).toEqual([]);
    expect(evaluateSignals({ ...calm, reminderRunMinutesAgo: null })).toEqual([]);
    expect(evaluateSignals({ ...calm, emailConfigured: false, emailErrors24h: 99 })).toEqual([]);
  });
});

describe("monetização sem cobrança", () => {
  it("códigos de cupom normalizados", () => {
    expect(normalizeCouponCode(" bem-vindo30 ")).toBe("BEM-VINDO30");
    expect(normalizeCouponCode("ab")).toBeNull();
    expect(normalizeCouponCode("cupom com espaço")).toBe("CUPOMCOMESPAO");
    expect(normalizeCouponCode(42)).toBeNull();
  });

  it("as funções gratuitas de hoje ficam travadas no Free", () => {
    expect(isLockedFree("free", "treinos_basicos")).toBe(true);
    expect(isLockedFree("free", "lembretes")).toBe(true);
    expect(isLockedFree("free", "ia_avancada")).toBe(false);
    expect(isLockedFree("premium", "treinos_basicos")).toBe(false);
  });
});
