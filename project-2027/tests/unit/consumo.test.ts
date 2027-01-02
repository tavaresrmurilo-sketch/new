import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

const { brakeFor, capacityFrom, dailyPace, economyFor, projectMonth, projectWindow } = await import("@/lib/admin/consumption");
type Quota = Parameters<typeof brakeFor>[0][number];

afterEach(() => vi.unstubAllEnvs());

/** 31 dias terminando hoje: os últimos valores dados, o resto zero. */
const days = (...last: number[]) => [...Array.from({ length: 31 - last.length }, () => 0), ...last];
const same = (value: number, today = value) => [...Array.from({ length: 30 }, () => value), today];

describe("ritmo de consumo", () => {
  it("é a média dos três últimos dias completos", () => {
    expect(dailyPace(days(100, 1, 2, 3, 0))).toBe(2);
    // Começou a medir há dois dias: os dias sem medida não puxam a média para baixo.
    expect(dailyPace(days(4, 6, 1))).toBe(5);
    expect(dailyPace(days())).toBe(0);
  });

  it("um dia de divulgação conta na hora, mesmo sem ter terminado", () => {
    expect(dailyPace(days(2, 2, 2, 30))).toBe(30);
  });
});

describe("cota do mês", () => {
  it("o que já foi mais o ritmo até o dia 1º", () => {
    // Meio de janeiro, 2 por dia desde o dia 1º: 15 dias completos e mais 15,5 pela frente, hoje incluído.
    const q = projectMonth(same(2, 1), 100, new Date("2027-01-16T12:00:00Z"));
    expect(q.used).toBe(31);
    expect(q.projected).toBeCloseTo((31 + 2 * 15.5) / 100, 5);
    expect(q.endsAt).toBeNull();
  });

  it("diz em que dia acaba", () => {
    const now = new Date("2027-01-16T00:00:00Z");
    const q = projectMonth(same(5, 0), 100, now);
    expect(q).toMatchObject({ used: 75, share: 0.75 });
    expect(q.endsAt).toEqual(new Date("2027-01-21T00:00:00Z"));
    expect(projectMonth(same(10, 0), 100, now).endsAt).toEqual(now);
  });

  it("o mês novo começa do zero, mas já com o ritmo do anterior", () => {
    const q = projectMonth(same(4, 0), 100, new Date("2027-02-01T00:00:00Z"));
    expect(q).toMatchObject({ used: 0, share: 0 });
    expect(q.projected).toBeCloseTo((4 * 28) / 100, 5);
    expect(q.endsAt).toEqual(new Date("2027-02-26T00:00:00Z"));
  });
});

describe("cota dos últimos 30 dias", () => {
  const now = new Date("2027-01-16T00:00:00Z");
  it("no mesmo ritmo, nem sobe nem desce", () => {
    const q = projectWindow(same(10), 400, now);
    expect(q.used).toBe(300);
    expect(q.projected).toBeCloseTo(0.75, 5);
    expect(q.endsAt).toBeNull();
  });

  it("cresceu: acaba quando os dias fracos saírem da soma", () => {
    const q = projectWindow(days(20, 20, 20, 20), 400, now);
    expect(q.used).toBe(80);
    expect(q.projected).toBeCloseTo(600 / 400, 5);
    expect(q.endsAt).toEqual(new Date("2027-02-01T00:00:00Z")); // faltam 320, a 20 por dia
  });

  it("um pico antigo que já está saindo não vira alarme", () => {
    const q = projectWindow([0, 200, ...Array.from({ length: 29 }, () => 1)], 400, now);
    expect(q.used).toBe(229);
    expect(q.projected).toBeCloseTo(229 / 400, 2);
  });
});

const quota = (key: Quota["key"], values: Partial<Quota>): Quota => ({ key, service: "", label: "", period: "mês", used: 0, limit: 1, unit: "", share: 0.1, projected: 0.1, endsAt: null, ...values });
const soon = new Date("2027-01-20T00:00:00Z");

describe("nível de economia", () => {
  const level = (projected: number, current: Parameters<typeof economyFor>[1]) => economyFor([quota("chamadas", { period: "30 dias", projected })], current);

  it("sobe com 80% e com 100% do que cabe", () => {
    expect([0.79, 0.8, 0.99, 1].map((p) => level(p, "normal"))).toEqual(["normal", "atencao", "atencao", "economia"]);
  });

  it("só desce com 10 pontos de folga", () => {
    expect([0.91, 0.89, 0.71, 0.69].map((p) => level(p, "economia"))).toEqual(["economia", "atencao", "atencao", "normal"]);
    expect([0.71, 0.69].map((p) => level(p, "atencao"))).toEqual(["atencao", "normal"]);
  });

  it("só olha as cotas que o pré-carregamento gasta", () => {
    expect(economyFor([quota("banco_horas", { projected: 1.5, endsAt: soon }), quota("banco_espaco", { share: 0.95, projected: 0.95 }), quota("emails", { projected: 1 })], "normal")).toBe("normal");
    expect(economyFor([quota("banco_transferencia", { projected: 1.1, endsAt: soon })], "normal")).toBe("economia");
  });
});

describe("freio", () => {
  it("espaço: liga com 90%, solta abaixo de 85%", () => {
    const brake = (share: number, on: boolean) => brakeFor([quota("banco_espaco", { period: "total", share })], on);
    expect([0.84, 0.89, 0.9, 1].map((share) => brake(share, false))).toEqual([false, false, true, true]);
    expect([0.84, 0.85, 0.9].map((share) => brake(share, true))).toEqual([false, true, true]);
  });

  it("cota do mês: só se ela for acabar antes da hora", () => {
    expect(brakeFor([quota("banco_horas", { share: 0.92, projected: 0.97 })], false)).toBe(false);
    expect(brakeFor([quota("banco_horas", { share: 0.92, projected: 1.2, endsAt: soon })], false)).toBe(true);
    expect(brakeFor([quota("chamadas", { period: "30 dias", share: 0.5, projected: 1.2, endsAt: soon })], false)).toBe(false);
    // As do dia voltam à meia-noite e têm as próprias reservas.
    expect(brakeFor([quota("emails", { period: "dia", share: 1, projected: 1, endsAt: soon })], false)).toBe(false);
  });
});

describe("quantas pessoas cabem", () => {
  const usage = (calls: number, cpuMs: number, bytes: number) => ({ chamadas: same(calls, 0), processador: same(cpuMs, 0), banco_transferencia: same(bytes, 0) });

  it("pelo gasto médio por pessoa; vale a cota mais apertada", () => {
    // 20 pessoas: 50 chamadas, 400 ms e 0,4 MB cada uma, por dia.
    expect(capacityFrom(20, usage(1_000, 8_000, 8_000_000))).toEqual({ people: 432, limitedBy: "banco_transferencia", activePerDay: 20 });
    vi.stubEnv("DATABASE_TRANSFER_GB", "500");
    expect(capacityFrom(20, usage(1_000, 8_000, 8_000_000))).toEqual({ people: 666, limitedBy: "chamadas", activePerDay: 20 });
  });

  it("com pouca gente ou sem uma semana medida, não arrisca um número", () => {
    expect(capacityFrom(9.9, usage(1_000, 8_000, 8_000_000))).toBeNull();
    expect(capacityFrom(20, { ...usage(1_000, 8_000, 8_000_000), chamadas: days(1_000, 1_000, 500) })).toBeNull();
  });
});
