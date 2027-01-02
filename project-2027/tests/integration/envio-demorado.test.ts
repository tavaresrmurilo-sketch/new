import { and, desc, eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAnnouncement } from "@/app/admin/actions";
import { GET as cronReminders } from "@/app/api/cron/reminders/route";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { announcements, apiUsage, cronRuns, notificationLog, notifications, pushSubscriptions, tasks, users } from "@/lib/db/schema";
import { runMorningDigest, runReminders } from "@/lib/reminders-runner";
import { actAs, createUser, form, makeAdmin, today, type TestUser } from "./helpers";
import { queriesOf } from "./queries";

// Serviço de push que só responde quando o teste deixa.
const push = vi.hoisted(() => ({ calls: [] as string[], gate: null as Promise<void> | null, fail: "" }));
vi.mock("web-push", () => ({
  setVapidDetails: () => {},
  sendNotification: async (sub: { endpoint: string }) => {
    push.calls.push(sub.endpoint);
    await push.gate;
    if (sub.endpoint === push.fail) throw Object.assign(new Error("indisponível"), { statusCode: 503 });
    return { statusCode: 201 };
  },
}));

const HOST = Symbol.for("@vercel/request-context");
const host = globalThis as { [HOST]?: { get: () => { waitUntil: (work: Promise<unknown>) => void } } };
let kept: Promise<unknown>[];
const hold = () => {
  let open = () => {};
  push.gate = new Promise((resolve) => (open = resolve));
  return () => (push.gate = null, open());
};

const day = addDays(today(), 5);
const at = (time: string) => new Date(`${day}T${time}:07-03:00`);
const endpointOf = (user: TestUser) => `https://push.example/${user.id}`;
let people: TestUser[];

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "chave-publica-de-teste";
  process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";
  await db.delete(pushSubscriptions);
  people = [];
  for (let i = 0; i < 4; i++) people.push(await createUser());
  await db.insert(pushSubscriptions).values(people.map((p) => ({ userId: p.id, endpoint: endpointOf(p), p256dh: "p", auth: "a" })));
  // Uma tarefa às 3h para cada conta: nesse horário é o único aviso possível.
  await db.insert(tasks).values(people.map((p) => ({ userId: p.id, title: "Remédio", dueDate: day, dueTime: "03:00" })));
});

beforeEach(() => {
  push.calls = [];
  push.fail = "";
  kept = [];
  host[HOST] = { get: () => ({ waitUntil: (work) => void kept.push(work) }) };
});
afterEach(() => {
  push.gate = null;
  delete host[HOST];
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "";
  process.env.VAPID_PRIVATE_KEY = "";
  await db.delete(users).where(inArray(users.id, people.map((p) => p.id)));
});

const pushedToday = async () =>
  Number((await db.select({ n: apiUsage.value }).from(apiUsage).where(and(eq(apiUsage.service, "push"), eq(apiUsage.metric, "enviadas"), eq(apiUsage.date, new Date().toISOString().slice(0, 10)))))[0]?.n ?? 0);

describe("lembretes com muita gente para avisar", () => {
  it("a resposta sai antes de o agendador desistir, e o envio vai até o fim", async () => {
    const open = hold();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: at("03:00") });
    const answer = cronReminders(new Request("http://localhost/api/cron/reminders", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    while (push.calls.length < people.length) await new Promise((resolve) => setImmediate(resolve));
    vi.advanceTimersByTime(20_000);
    const response = await answer;
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ ok: true, running: true });
    expect(kept.length).toBeGreaterThan(0);
    vi.useRealTimers();
    open();
    await Promise.all(kept);
    const [run] = await db.select().from(cronRuns).where(eq(cronRuns.job, "lembretes")).orderBy(desc(cronRuns.finishedAt)).limit(1);
    expect(run).toMatchObject({ status: "ok", details: { sent: people.length } });
    await db.delete(cronRuns).where(eq(cronRuns.id, run!.id));
  });

  it("os envios da visita entram no consumo de uma vez só", async () => {
    await db.delete(notificationLog).where(inArray(notificationLog.userId, people.map((p) => p.id)));
    await db.delete(notifications).where(inArray(notifications.userId, people.map((p) => p.id)));
    const before = await pushedToday();
    const { result, queries } = await queriesOf(() => runReminders(at("03:00")));
    expect(result).toMatchObject({ sent: people.length });
    expect(queries.filter((q) => q.startsWith('insert into "api_usage"'))).toHaveLength(1);
    expect(await pushedToday()).toBe(before + people.length);
  });

  it("perto do limite da hospedagem, para de começar envios; a visita seguinte manda o que faltou", async () => {
    await db.delete(notificationLog).where(inArray(notificationLog.userId, people.map((p) => p.id)));
    await db.delete(notifications).where(inArray(notifications.userId, people.map((p) => p.id)));
    const clock = vi.spyOn(performance, "now").mockReturnValueOnce(1_000).mockReturnValue(1_000 + 4 * 60_000 + 1);
    expect(await runReminders(at("03:00"))).toMatchObject({ checked: people.length, sent: 0, next: null });
    expect(push.calls).toEqual([]);
    clock.mockRestore();
    expect(await runReminders(at("03:15"))).toMatchObject({ sent: people.length });
  });

  it("o resumo da manhã deixa tempo para as outras tarefas do dia", async () => {
    const clock = vi.spyOn(performance, "now").mockReturnValueOnce(1_000).mockReturnValue(1_000 + 2 * 60_000 + 1);
    expect(await runMorningDigest(at("09:00"))).toBe(0);
    expect(push.calls).toEqual([]);
    clock.mockRestore();
    expect(await runMorningDigest(at("09:00"))).toBe(people.length);
  });
});

describe("comunicado com muita gente para avisar", () => {
  const send = async (title: string) => createAnnouncement(form({ title, body: "Mensagem de teste.", audience: "todos", level: "info", days: "1", push: "on" }));
  const saved = async (title: string) => (await db.select().from(announcements).where(eq(announcements.title, title)))[0]!;
  let admin: TestUser;

  beforeAll(async () => {
    admin = await createUser();
    await makeAdmin(admin);
  });
  beforeEach(async () => {
    actAs(admin);
    // Libera o limite de um comunicado por notificação a cada 24 h.
    await db.update(announcements).set({ pushSentAt: null });
  });
  afterAll(async () => {
    // O banco é compartilhado: outros arquivos testam a ativação do primeiro administrador e os comunicados ativos.
    await db.delete(announcements).where(inArray(announcements.title, ["Chega aos poucos", "Uma falha só"]));
    await db.delete(users).where(eq(users.id, admin.id));
  });

  it("responde em 15 segundos, termina depois e não deixa mandar tudo de novo", async () => {
    const open = hold();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const answer = send("Chega aos poucos");
    while (push.calls.length < people.length) await new Promise((resolve) => setImmediate(resolve));
    // Ainda saindo, e a vaga do dia já está tomada.
    expect(await saved("Chega aos poucos")).toMatchObject({ pushSentAt: expect.any(Date), pushRecipients: null });
    vi.advanceTimersByTime(15_000);
    expect(await answer).toMatchObject({ ok: true, message: expect.stringContaining(`A notificação está saindo para ${people.length} pessoas`) });
    vi.useRealTimers();
    open();
    await Promise.all(kept);
    expect(await saved("Chega aos poucos")).toMatchObject({ pushRecipients: people.length });
  });

  it("uma falha numa conta não para as outras", async () => {
    push.fail = endpointOf(people[1]!);
    expect(await send("Uma falha só")).toMatchObject({ ok: true, message: expect.stringContaining(`Notificação entregue em ${people.length - 1} aparelhos.`) });
    expect(push.calls).toHaveLength(people.length);
    const rows = (await db.select().from(notifications).where(inArray(notifications.userId, people.map((p) => p.id)))).filter((n) => n.title === "Uma falha só");
    expect(rows).toHaveLength(people.length);
    expect(rows.filter((r) => r.pushedAt).map((r) => r.userId).sort()).toEqual(people.filter((_, i) => i !== 1).map((p) => p.id).sort());
  });
});
