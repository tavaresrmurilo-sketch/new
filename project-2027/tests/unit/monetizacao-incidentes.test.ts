import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

const { evaluateSignals } = await import("@/lib/admin/incidents");
const { isLockedFree, normalizeCouponCode } = await import("@/lib/monetization");

type Quota = Parameters<typeof evaluateSignals>[0]["quotas"][number];
const now = new Date("2027-01-12T12:00:00Z");
const quota = (key: Quota["key"], values: Partial<Quota>): Quota => ({ key, service: "", label: "", period: "mês", used: 0, limit: 100, unit: "", share: 0.2, projected: 0.6, endsAt: null, ...values });

const calm = {
  errorsLastHour: 0,
  reminderRunMinutesAgo: 10,
  reminderLastStatus: "ok",
  schedulerExpected: true,
  pushSent24h: 100,
  pushFailed24h: 2,
  quotas: [quota("banco_horas", {}), quota("banco_espaco", { period: "total", share: 0.1, projected: 0.1 }), quota("chamadas", { period: "30 dias" })],
  economy: "normal" as "normal" | "atencao" | "economia",
  brake: false,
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
    const kinds = (s: Partial<typeof calm>) => evaluateSignals({ ...calm, ...s }, now).map((f) => `${f.kind}:${f.severity}`);
    expect(kinds({ errorsLastHour: 12 })).toEqual(["erros:aviso"]);
    expect(kinds({ errorsLastHour: 60 })).toEqual(["erros:grave"]);
    expect(kinds({ reminderRunMinutesAgo: 50 })).toEqual(["agendador:aviso"]);
    expect(kinds({ reminderRunMinutesAgo: 200 })).toEqual(["agendador:grave"]);
    expect(kinds({ reminderLastStatus: "erro" })).toEqual(["agendador:aviso"]);
    expect(kinds({ pushSent24h: 3, pushFailed24h: 15 })).toEqual(["push:aviso"]);
    expect(kinds({ emailErrors24h: 6 })).toEqual(["email:aviso"]);
    expect(kinds({ copies: { keys: "conferida", database: "atrasada", databaseAgeDays: 8 } })).toEqual(["copias:aviso"]);
    expect(kinds({ adminRefused24h: 3 })).toEqual(["painel:aviso"]);
    expect(kinds({ adminFailed24h: 5 })).toEqual(["painel:aviso"]);
    expect(kinds({ adminRefused24h: 10 })).toEqual(["painel:grave"]);
    expect(kinds({ adminFailed24h: 15 })).toEqual(["painel:grave"]);
  });

  it("cotas: avisa com 80% ou quando vai acabar antes da hora, e fica grave perto do fim", () => {
    const alert = (...list: Quota[]) => evaluateSignals({ ...calm, quotas: list }, now).map((f) => `${f.kind}:${f.severity}`);
    const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000);
    expect(alert(quota("banco_horas", { share: 0.79, projected: 0.99 }))).toEqual([]);
    expect(alert(quota("banco_horas", { share: 0.81, projected: 0.9 }))).toEqual(["processamento:aviso"]);
    expect(alert(quota("banco_horas", { share: 0.3, projected: 1.1, endsAt: inDays(12) }))).toEqual(["processamento:aviso"]);
    expect(alert(quota("banco_horas", { share: 0.7, projected: 1.4, endsAt: inDays(2) }))).toEqual(["processamento:grave"]);
    expect(alert(quota("banco_horas", { share: 0.96, projected: 0.99 }))).toEqual(["processamento:grave"]);
    expect(alert(quota("banco_espaco", { period: "total", share: 0.84, projected: 0.84 }))).toEqual(["armazenamento:aviso"]);
    expect(alert(quota("banco_transferencia", { share: 0.5, projected: 1.2, endsAt: inDays(8) }))).toEqual(["transferencia:aviso"]);
    // As três cotas da hospedagem dão um aviso só, o da mais apertada.
    const host = [quota("chamadas", { period: "30 dias", share: 0.85, projected: 0.9 }), quota("processador", { period: "30 dias", share: 0.6, projected: 1.3, endsAt: inDays(9) })];
    expect(alert(...host)).toEqual(["hospedagem:aviso"]);
    expect(evaluateSignals({ ...calm, quotas: host }, now)[0]!.title).toBe("Hospedagem perto do limite de processador");
    // Do dia: e-mails avisam antes de acabar; a IA, só quando acaba, porque o modo básico continua.
    expect(alert(quota("emails", { period: "dia", share: 0.8, projected: 0.8 }))).toEqual(["emails_do_dia:aviso"]);
    expect(alert(quota("emails", { period: "dia", share: 1, projected: 1, endsAt: now }))).toEqual(["emails_do_dia:grave"]);
    expect(alert(quota("ia", { period: "dia", share: 0.99, projected: 0.99 }))).toEqual([]);
    expect(alert(quota("ia", { period: "dia", share: 1, projected: 1, endsAt: now }))).toEqual(["ia_do_dia:aviso"]);
  });

  it("o aviso de uma cota diz quanto foi, quando acaba, o que acontece e o que o app já fez", () => {
    const detail = (list: Quota[], more: Partial<typeof calm> = {}) => evaluateSignals({ ...calm, quotas: list, ...more }, now)[0]?.detail;
    const hours = quota("banco_horas", { used: 92, unit: "CU-h", share: 0.92, projected: 1.6, endsAt: new Date("2027-01-15T12:00:00Z") });
    expect(detail([hours])).toBe("92 CU-h de 100 CU-h neste mês (92%). No ritmo atual, acaba por volta de 15 jan. Se acabar, a Neon desliga o banco e o app para até o mês virar.");
    expect(detail([hours], { brake: true, economy: "economia" })).toMatch(/até o mês virar\. Contas novas estão pausadas, e cada conta pode fazer menos alterações por dia\.$/);
    const calls = quota("chamadas", { period: "30 dias", used: 700_000, limit: 1_000_000, share: 0.7, projected: 1.2, endsAt: new Date("2027-01-20T12:00:00Z") });
    expect(detail([calls], { brake: true, economy: "economia" })).toBe(
      "700.000 de 1.000.000 nos últimos 30 dias (70%). No ritmo atual, acaba por volta de 20 jan. Se acabar, a Vercel tira o app do ar, e pode levar até 30 dias para voltar. Para poupar, o app já deixa menos telas prontas antes do toque.",
    );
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
