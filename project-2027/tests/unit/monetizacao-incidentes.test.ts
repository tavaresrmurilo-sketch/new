import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

const { brakeFor, evaluateSignals } = await import("@/lib/admin/incidents");
const { isLockedFree, normalizeCouponCode } = await import("@/lib/monetization");

const calm = {
  errorsLastHour: 0,
  reminderRunMinutesAgo: 10,
  reminderLastStatus: "ok",
  schedulerExpected: true,
  pushSent24h: 100,
  pushFailed24h: 2,
  dbBytes: 50 * 1024 * 1024,
  storageBrake: false,
  compute: { hours: 20, limit: 100, share: 0.2, projected: 0.6 },
  emailConfigured: true,
  emailErrors24h: 0,
  copies: { keys: "conferida", database: "conferida", databaseAgeDays: 2 } as Parameters<typeof evaluateSignals>[0]["copies"],
  adminRefused24h: 1,
  adminFailed24h: 2,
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
    expect(kinds({ copies: { keys: "conferida", database: "atrasada", databaseAgeDays: 8 } })).toEqual(["copias:aviso"]);
    expect(kinds({ compute: { hours: 81, limit: 100, share: 0.81, projected: 0.9 } })).toEqual(["processamento:aviso"]);
    expect(kinds({ compute: { hours: 30, limit: 100, share: 0.3, projected: 1.1 } })).toEqual(["processamento:aviso"]);
    expect(kinds({ compute: { hours: 96, limit: 100, share: 0.96, projected: 1 } })).toEqual(["processamento:grave"]);
    expect(kinds({ adminRefused24h: 3 })).toEqual(["painel:aviso"]);
    expect(kinds({ adminFailed24h: 5 })).toEqual(["painel:aviso"]);
    expect(kinds({ adminRefused24h: 10 })).toEqual(["painel:grave"]);
    expect(kinds({ adminFailed24h: 15 })).toEqual(["painel:grave"]);
  });

  it("freio de espaço: liga com 90%, solta abaixo de 85%, e o aviso explica o que muda", () => {
    expect([0.84, 0.89, 0.9, 1].map((share) => brakeFor(share, false))).toEqual([false, false, true, true]);
    expect([0.84, 0.85, 0.9].map((share) => brakeFor(share, true))).toEqual([false, true, true]);
    const detail = (storageBrake: boolean) => evaluateSignals({ ...calm, dbBytes: 470 * 1024 * 1024, storageBrake })[0]?.detail;
    expect(detail(true)).toBe("92% dos 512 MB do plano da Neon. Até baixar de 85%, contas novas ficam pausadas e cada conta pode fazer menos alterações por dia.");
    expect(detail(false)).toBe("92% dos 512 MB do plano da Neon.");
  });

  it("plano maior do banco: os limites vêm das variáveis", () => {
    vi.stubEnv("DATABASE_STORAGE_MB", "10240");
    expect(evaluateSignals({ ...calm, dbBytes: 500 * 1024 * 1024 })).toEqual([]);
    vi.stubEnv("DATABASE_STORAGE_MB", "sem número");
    expect(evaluateSignals({ ...calm, dbBytes: 500 * 1024 * 1024 }).map((f) => f.kind)).toEqual(["armazenamento"]);
    vi.unstubAllEnvs();
  });

  it("cópias de segurança: diz o que falta e some quando está em dia", () => {
    const detail = (copies: (typeof calm)["copies"]) => evaluateSignals({ ...calm, copies })[0]?.detail;
    expect(detail({ keys: "nenhuma", database: "nenhuma", databaseAgeDays: null })).toMatch(/Falta uma cópia conferida das chaves.*Ainda não há cópia do banco/);
    expect(detail({ keys: "desatualizada", database: "conferida", databaseAgeDays: 1 })).toMatch(/^As chaves do servidor mudaram/);
    expect(detail({ keys: "conferida", database: "atrasada", databaseAgeDays: 30 })).toMatch(/^A última cópia do banco foi há 30 dias/);
    expect(detail({ keys: "conferida", database: "nao_conferida", databaseAgeDays: 0 })).toMatch(/^A cópia do banco mais recente ainda não foi conferida/);
    expect(detail({ keys: "conferida", database: "conferida", databaseAgeDays: 7 })).toBeUndefined();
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
