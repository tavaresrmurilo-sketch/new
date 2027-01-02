import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Memória compartilhada da hospedagem, simulada: um Map por publicação, com a mesma interface.
const host = vi.hoisted(() => ({ memory: new Map<string, unknown>(), sets: [] as string[], fail: false }));
vi.mock("@vercel/functions", () => ({
  getCache: ({ namespace }: { namespace: string }) => ({
    get: async (key: string) => host.memory.get(`${namespace}/${key}`) ?? null,
    set: async (key: string, value: unknown) => {
      host.sets.push(key);
      if (!host.fail) host.memory.set(`${namespace}/${key}`, structuredClone(value));
    },
    delete: async (key: string) => void host.memory.delete(`${namespace}/${key}`),
  }),
}));

const min = (n: number) => n * 60_000;
const START = Date.parse("2027-01-10T12:00:00Z");

describe("visitas que não acordam o banco", () => {
  let visits: typeof import("@/lib/visits");

  beforeEach(async () => {
    vi.useFakeTimers({ now: START, toFake: ["Date"] });
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_DEPLOYMENT_ID", "dpl_1");
    host.memory.clear();
    host.sets.length = 0;
    host.fail = false;
    vi.resetModules();
    visits = await import("@/lib/visits");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const pass = (at: number) => (vi.setSystemTime(at), visits.startVisit(new Date(at)));
  /** Uma visita completa, com a previsão de que nada vence até `next`. */
  const full = async (at: number, next: number | null) => {
    const visit = await pass(at);
    expect(visit.quietUntil).toBeNull();
    await visit.done(next === null ? null : new Date(next));
  };
  const write = async (at: number, query: string) => {
    vi.setSystemTime(at);
    visits.noteWrite(query);
    // A anotação é feita por fora, sem segurar a gravação.
    await new Promise((resolve) => setTimeout(resolve, 5));
  };

  it("fora da hospedagem, toda visita vai ao banco", async () => {
    vi.stubEnv("VERCEL", "");
    await full(START, START + min(60));
    await full(START + min(15), START + min(60));
    expect(host.sets).toEqual([]);
  });

  it("depois de duas visitas completas, as seguintes esperam até o próximo horário", async () => {
    // Na primeira não há anotação de mudanças: a seguinte também confere o banco.
    await full(START, START + min(70));
    await full(START + min(15), START + min(70));
    for (const at of [30, 45, 60]) expect((await pass(START + min(at))).quietUntil).toEqual(new Date(START + min(70)));
    await full(START + min(75), START + min(200));
    expect((await pass(START + min(90))).quietUntil).toEqual(new Date(START + min(200)));
  });

  it("sem previsão (um envio falhou, por exemplo), a próxima visita vai ao banco", async () => {
    await full(START, START + min(70));
    await full(START + min(15), null);
    await full(START + min(30), START + min(70));
    expect((await pass(START + min(45))).quietUntil).not.toBeNull();
  });

  it("uma tarefa nova desfaz a anotação, mesmo criada logo antes ou durante a leitura da visita", async () => {
    const task = 'insert into "tasks" ("id", "user_id") values ($1, $2)';
    await full(START, START + min(180));
    await full(START + min(15), START + min(180));
    expect((await pass(START + min(30))).quietUntil).not.toBeNull();

    await write(START + min(31), task);
    await full(START + min(45), START + min(180)); // viu a tarefa
    expect((await pass(START + min(60))).quietUntil).not.toBeNull();

    // A segunda mudança em menos de 5 minutos não é anotada de novo: a margem da visita cobre.
    await write(START + min(73), task);
    await write(START + min(75) + 200, task);
    await full(START + min(75), START + min(180));
    await full(START + min(90), START + min(180));
    expect((await pass(START + min(105))).quietUntil).not.toBeNull();
  });

  it("se a memória da hospedagem perder a anotação de mudanças, as duas visitas seguintes vão ao banco", async () => {
    await full(START, START + min(180));
    await full(START + min(15), START + min(180));
    host.memory.delete("visitas-dpl_1/mudou");
    await full(START + min(30), START + min(180));
    await full(START + min(45), START + min(180));
    expect((await pass(START + min(60))).quietUntil).not.toBeNull();
  });

  it("uma publicação nova começa sem anotação", async () => {
    await full(START, START + min(180));
    await full(START + min(15), START + min(180));
    vi.stubEnv("VERCEL_DEPLOYMENT_ID", "dpl_2");
    await full(START + min(30), START + min(180));
  });

  it("só interessa o que pode antecipar um aviso ou o que o monitoramento confere", async () => {
    const marks = async (query: string) => {
      host.sets.length = 0;
      // Cada gravação num servidor que ainda não anotou nada.
      vi.resetModules();
      (await import("@/lib/visits")).noteWrite(query);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return host.sets.length > 0;
    };
    for (const query of ['insert into "events" ("id") values ($1)', 'update "profiles" set "wake_time" = $1', 'update "tasks" set "due_time" = $1', 'insert into "push_subscriptions" ("id") values ($1) on conflict do update', 'insert into "snoozed_reminders" ("id") values ($1)', 'insert into "error_log" ("source") values ($1)', 'insert into "email_log" ("kind") values ($1)'])
      expect(await marks(query), query).toBe(true);
    for (const query of ['select "id" from "tasks"', 'delete from "tasks" where "id" = $1', 'insert into "hydration_logs" ("id") values ($1)', 'update "push_subscriptions" set "failure_count" = $1', 'update "email_log" set "delivery" = $1', 'insert into "notification_log" ("key") values ($1)', 'insert into "events_backup" ("id") values ($1)'])
      expect(await marks(query), query).toBe(false);
  });

  it("anotação que não foi gravada é tentada de novo na próxima mudança", async () => {
    const task = 'insert into "tasks" ("id") values ($1)';
    host.fail = true;
    await write(START, task);
    expect(host.sets).toEqual(["mudou", "mudou"]);
    host.fail = false;
    await write(START + 1000, task);
    expect(host.memory.get("visitas-dpl_1/mudou")).toBe(START + 1000);
  });

  it("a última passagem conta as visitas que não foram ao banco; sem a memória, vale o silêncio previsto", async () => {
    const run = (next: number | null) => ({ startedAt: new Date(START + min(15)), details: { next: next === null ? null : new Date(next).toISOString() } });
    await full(START, START + min(180));
    await full(START + min(15), START + min(180));
    await pass(START + min(30));
    expect(await visits.lastPass(run(START + min(180)), new Date(START + min(90)))).toEqual(new Date(START + min(30)));
    host.memory.clear();
    expect(await visits.lastPass(run(START + min(180)), new Date(START + min(90)))).toEqual(new Date(START + min(90)));
    expect(await visits.lastPass(run(START + min(60)), new Date(START + min(90)))).toEqual(new Date(START + min(60)));
    expect(await visits.lastPass(run(null), new Date(START + min(90)))).toEqual(new Date(START + min(15)));
    expect(await visits.lastPass(null)).toBeNull();
  });
});
