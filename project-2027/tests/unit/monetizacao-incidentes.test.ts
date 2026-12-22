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
  copies: { keys: "conferida", databaseAgeDays: 2 } as Parameters<typeof evaluateSignals>[0]["copies"],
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
    expect(kinds({ copies: { keys: "conferida", databaseAgeDays: 8 } })).toEqual(["copias:aviso"]);
  });

  it("cópias de segurança: diz o que falta e some quando está em dia", () => {
    const detail = (copies: (typeof calm)["copies"]) => evaluateSignals({ ...calm, copies })[0]?.detail;
    expect(detail({ keys: "nenhuma", databaseAgeDays: null })).toMatch(/Falta uma cópia conferida das chaves.*Ainda não há cópia do banco/);
    expect(detail({ keys: "desatualizada", databaseAgeDays: 1 })).toMatch(/^As chaves do servidor mudaram/);
    expect(detail({ keys: "conferida", databaseAgeDays: 30 })).toMatch(/^A última cópia do banco foi há 30 dias/);
    expect(detail({ keys: "conferida", databaseAgeDays: 7 })).toBeUndefined();
    // Sem a chave de dados no servidor não há como criar cópias: nenhum aviso.
    expect(detail(null)).toBeUndefined();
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
