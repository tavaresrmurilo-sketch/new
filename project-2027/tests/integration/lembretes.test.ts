import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as cronReminders } from "@/app/api/cron/reminders/route";
import { db } from "@/lib/db";
import { events, habitLogs, habits, profiles, pushSubscriptions, tasks } from "@/lib/db/schema";
import { addDays } from "@/lib/dates";
import { runReminders } from "@/lib/reminders-runner";
import { createUser, notificationTarget, register, today, type TestUser } from "./helpers";

// Serviço de push simulado: guarda o que seria enviado a cada aparelho.
const push = vi.hoisted(() => ({ sent: [] as Array<{ endpoint: string; title: string; body: string; url: string }> }));
vi.mock("web-push", () => ({
  setVapidDetails: () => {},
  sendNotification: async (sub: { endpoint: string }, body: string) => {
    if (sub.endpoint.includes("expirado")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
    push.sent.push({ endpoint: sub.endpoint, ...JSON.parse(body) });
    return { statusCode: 201 };
  },
}));

const keys = { p256dh: "p256dh-de-teste", auth: "auth-de-teste" };
async function addDevice(user: TestUser, endpoint: string) {
  await db.insert(pushSubscriptions).values({ userId: user.id, endpoint, ...keys });
  devicesCreated.push(endpoint);
}
async function setHabitsTime(user: TestUser, time: string) {
  const [p] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
  await db.update(profiles).set({ notificationPrefs: { ...p!.notificationPrefs, habitsTime: time } }).where(eq(profiles.userId, user.id));
}

let u1: TestUser;
let u2: TestUser;
const devicesCreated: string[] = [];
// 20:35 em São Paulo (UTC-3): horário do lembrete de hábitos configurado para 20:30.
const now = new Date(`${today()}T20:35:00-03:00`);

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "chave-publica-de-teste";
  process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";

  u1 = await createUser({ onboarding: { goals: ["ganhar_massa"] } });
  u2 = await createUser({ onboarding: { goals: ["sono"] } });
  const noDevice = await createUser();
  const notOnboarded = await register();
  const asleep = await createUser({ onboarding: { timezone: "Asia/Kolkata" } }); // 05:05 por lá: dormindo

  await addDevice(u1, "https://push.example/u1");
  await addDevice(u2, "https://push.example/u2-celular");
  await addDevice(u2, "https://push.example/u2-expirado");
  await addDevice(notOnboarded, "https://push.example/sem-cadastro");
  await addDevice(asleep, "https://push.example/dormindo");
  for (const u of [u1, u2, noDevice, asleep]) await setHabitsTime(u, "20:30");

  // u1 já bebeu água hoje: falta só o resto.
  const water = (await db.select().from(habits).where(eq(habits.userId, u1.id))).find((h) => h.name.startsWith("Beber água"));
  await db.insert(habitLogs).values({ habitId: water!.id, userId: u1.id, date: today() });
});

afterAll(async () => {
  for (const endpoint of devicesCreated) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
  process.env.VAPID_PUBLIC_KEY = "";
  process.env.VAPID_PRIVATE_KEY = "";
});

describe("lembretes na nuvem (executor do cron)", () => {
  it("processa só contas configuradas, com aparelho e acordadas; cada pessoa recebe só o que é seu", async () => {
    const result = await runReminders(now);
    expect(result.users).toBe(3); // u1, u2 e a conta que está dormindo
    expect(result.checked).toBe(2); // quem está dormindo, sem nada marcado para agora, é pulado
    expect(result.sent).toBeGreaterThanOrEqual(2);

    const toU1 = push.sent.filter((s) => s.endpoint.endsWith("/u1"));
    const toU2 = push.sent.filter((s) => s.endpoint.endsWith("/u2-celular"));
    // O aviso leva o link da central de notificações, que abre a tela dos hábitos.
    const habitsU1 = toU1.find((s) => /hábitos? hoje$/.test(s.title));
    const habitsU2 = toU2.find((s) => /hábitos? hoje$/.test(s.title));
    expect(await notificationTarget(habitsU1?.url)).toBe("/hoje#habitos");
    expect(await notificationTarget(habitsU2?.url)).toBe("/hoje#habitos");
    expect(habitsU1?.title).toBe("Faltam 2 hábitos hoje");
    expect(habitsU1?.body).toContain("Proteína nas principais refeições");
    expect(habitsU1?.body).not.toContain("Beber água");
    expect(habitsU2?.title).toBe("Faltam 3 hábitos hoje");
    expect(habitsU2?.body).toContain("Sem telas 30 minutos antes de dormir");
    for (const s of toU1) expect(s.body).not.toContain("Sem telas");
    for (const s of toU2) expect(s.body).not.toContain("Proteína");
    expect(push.sent.some((s) => /sem-cadastro|dormindo/.test(s.endpoint))).toBe(false);

    // Inscrição encerrada pelo navegador (410) é removida; a outra continua.
    const left = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, u2.id));
    expect(left.map((s) => s.endpoint)).toEqual(["https://push.example/u2-celular"]);
  });

  it("não repete o mesmo lembrete na execução seguinte (a cada 15 minutos)", async () => {
    const before = push.sent.length;
    const again = await runReminders(new Date(now.getTime() + 60_000));
    expect(again.sent).toBe(0);
    expect(push.sent.length).toBe(before);
  });

  it("fora do horário acordado, sai só o que a própria pessoa marcou, uma vez, e cada conta recebe o seu", async () => {
    const [early, late, resting] = await Promise.all([createUser(), createUser(), createUser()]);
    for (const [user, name] of [[early, "cedo"], [late, "tarde"], [resting, "folga"]] as const) await addDevice(user, `https://push.example/${name}`);
    const day = addDays(today(), 3);
    const at = (time: string, date = day) => new Date(`${date}T${time}:00-03:00`);
    await db.insert(tasks).values([
      { userId: early.id, title: "Remédio das cinco", dueDate: day, dueTime: "05:00" },
      { userId: early.id, title: "Já concluída", dueDate: day, dueTime: "05:00", completedAt: new Date() },
      { userId: resting.id, title: "Só à tarde", dueDate: day, dueTime: "15:00" },
    ]);
    await db.insert(events).values([
      // Toda semana, começando na semana passada; o aviso de 30 minutos cai às 04:55.
      { userId: early.id, title: "Ônibus do trabalho", date: addDays(day, -7), startTime: "05:25", recurrence: "weekly" },
      { userId: late.id, title: "Voo da madrugada", date: addDays(day, 1), startTime: "00:20", reminderMinutes: 30 },
      { userId: late.id, title: "Sem aviso nenhum", date: addDays(day, 1), startTime: "00:20", reminderMinutes: -1 },
      { userId: resting.id, title: "Prova", date: addDays(day, 1), startTime: "23:45", reminderMinutes: 1440 },
    ]);
    const since = async (when: Date) => {
      const from = push.sent.length;
      await runReminders(when);
      return push.sent.slice(from).filter((s) => /\/(?:cedo|tarde|folga)$/.test(s.endpoint)).map((s) => `${s.endpoint.split("/").at(-1)}: ${s.title}`).sort();
    };
    expect(await since(at("04:30"))).toEqual([]);
    expect(await since(at("05:02"))).toEqual(["cedo: Tarefa: Remédio das cinco", "cedo: Ônibus do trabalho"]);
    expect(await since(at("05:17"))).toEqual([]);
    expect(await since(at("23:52"))).toEqual(["folga: Prova", "tarde: Voo da madrugada"]);
    expect(await since(at("00:07", addDays(day, 1)))).toEqual([]);
  });

  it("a rota do cron exige o segredo no cabeçalho Authorization", async () => {
    expect((await cronReminders(new Request("http://localhost/api/cron/reminders"))).status).toBe(401);
    const wrong = new Request("http://localhost/api/cron/reminders", { headers: { authorization: "Bearer errado" } });
    expect((await cronReminders(wrong)).status).toBe(401);
    const ok = new Request("http://localhost/api/cron/reminders", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    const response = await cronReminders(ok);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, users: expect.any(Number), checked: expect.any(Number) });
  });
});
