import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTask } from "@/app/(app)/agenda/actions";
import { GET as cronReminders } from "@/app/api/cron/reminders/route";
import { servicesStatus } from "@/lib/admin/system";
import { db } from "@/lib/db";
import { cronRuns, pushSubscriptions, users } from "@/lib/db/schema";
import { addDays } from "@/lib/dates";
import { LOOK_AHEAD_MIN, personAt, possibleNow, recipientsWithDevice } from "@/lib/reminders-data";
import { noteWrite } from "@/lib/visits";
import { actAs, createUser, form, today, type TestUser } from "./helpers";
import { queriesOf } from "./queries";

// Serviço de push e memória compartilhada da hospedagem, simulados.
const host = vi.hoisted(() => ({ sent: [] as string[], memory: new Map<string, unknown>() }));
vi.mock("web-push", () => ({
  setVapidDetails: () => {},
  sendNotification: async (_: unknown, body: string) => (host.sent.push(JSON.parse(body).title), { statusCode: 201 }),
}));
vi.mock("@vercel/functions", () => ({
  getCache: () => ({
    get: async (key: string) => host.memory.get(key) ?? null,
    set: async (key: string, value: unknown) => void host.memory.set(key, value),
    delete: async (key: string) => void host.memory.delete(key),
  }),
}));

const night = addDays(today(), 2);
const at = (time: string) => new Date(`${night}T${time}:07-03:00`);
const visit = async (time: string) => {
  vi.setSystemTime(at(time));
  const { result, queries } = await queriesOf(() => cronReminders(new Request("http://localhost/api/cron/reminders", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })));
  expect(result.status).toBe(200);
  return { body: (await result.json()) as Record<string, unknown>, queries };
};

let person: TestUser;

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "chave-publica-de-teste";
  process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";
  await db.delete(pushSubscriptions);
  await db.delete(cronRuns);
  person = await createUser();
  await db.insert(pushSubscriptions).values({ userId: person.id, endpoint: "https://push.example/noite", p256dh: "p", auth: "a" });
  process.env.VERCEL = "1";
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterAll(async () => {
  vi.useRealTimers();
  delete process.env.VERCEL;
  process.env.VAPID_PUBLIC_KEY = "";
  process.env.VAPID_PRIVATE_KEY = "";
  await db.delete(cronRuns);
  await db.delete(users).where(eq(users.id, person.id));
});

describe("visitas do agendador sem acordar o banco", () => {
  it("de madrugada, sem nada a enviar, as visitas não fazem nenhuma consulta", async () => {
    expect((await visit("00:37")).body).toMatchObject({ ok: true, users: 1, sent: 0 });
    const second = await visit("00:52");
    expect(second.queries.length).toBeGreaterThan(5);
    // Nada antes das 7h: vale o limite do quanto se olha à frente.
    const until = new Date(Math.floor(at("00:52").getTime() / 60_000) * 60_000 + LOOK_AHEAD_MIN * 60_000);
    expect(Math.abs(Date.parse(second.body.next as string) - until.getTime())).toBeLessThanOrEqual(60_000);
    for (const time of ["01:07", "01:22", "01:37"]) {
      const { body, queries } = await visit(time);
      expect(body).toMatchObject({ ok: true, quiet: true });
      expect(queries).toEqual([]);
    }
    // No painel, o agendador continua em dia: conta a passagem, não só a visita completa.
    const scheduler = (await servicesStatus(at("01:39"))).find((s) => s.key === "agendador");
    expect(scheduler).toMatchObject({ state: "ok", detail: expect.stringMatching(/^Última passagem há 2 min, sem nada a enviar\. Última visita completa há \d+ min \(ok\)\.$/) });
  });

  it("uma tarefa marcada pelo app para dali a pouco avisa na hora, e as visitas voltam a esperar", async () => {
    vi.setSystemTime(at("01:40"));
    actAs(person);
    expect(await createTask(form({ title: "Remédio da madrugada", dueDate: night, dueTime: "02:30", priority: "2", category: "pessoal", repeat: "none" }))).toMatchObject({ ok: true });
    host.sent.length = 0;
    // A visita seguinte vê a tarefa e anota o horário dela.
    const seen = await visit("01:52");
    expect(seen.body.quiet).toBeUndefined();
    expect(Date.parse(seen.body.next as string)).toBe(Math.floor(at("02:22").getTime() / 60_000) * 60_000);
    expect((await visit("02:07")).body).toMatchObject({ quiet: true });
    expect(host.sent).toEqual([]);
    expect((await visit("02:22")).body).toMatchObject({ sent: 1 });
    expect(host.sent).toEqual(["Tarefa: Remédio da madrugada"]);
    expect((await visit("02:37")).body).toMatchObject({ quiet: true });
    expect(host.sent).toHaveLength(1);
  });

  it("toda tabela de onde saem os horários dos avisos desfaz a espera quando muda", async () => {
    const { queries } = await queriesOf(async () => possibleNow((await recipientsWithDevice()).map((r) => personAt(r, new Date())), (err) => expect.fail(String(err))));
    const tables = new Set(queries.flatMap((q) => [...q.matchAll(/(?:from|join) "([a-z_]+)"/g)].map((m) => m[1]!)));
    // De "users" vem só a data de nascimento, usada no texto.
    tables.delete("users");
    expect([...tables].sort()).toEqual(["events", "profiles", "push_subscriptions", "tasks", "workout_plans"]);
    for (const table of [...tables, "snoozed_reminders"]) {
      host.memory.delete("mudou");
      const changedAt = Date.now() + 10 * 60_000;
      vi.setSystemTime(changedAt);
      noteWrite(`insert into "${table}" ("id") values ($1)`);
      await vi.waitFor(() => expect(host.memory.get("mudou"), table).toBe(changedAt));
    }
  });
});
