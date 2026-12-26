import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { updateNotificationPrefs } from "@/app/(app)/ajustes/actions";
import { POST as snooze } from "@/app/api/push/snooze/route";
import { addDays } from "@/lib/dates";
import { getActivityTotals, getGamification } from "@/lib/data/gamification";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { runReminders } from "@/lib/reminders-runner";
import { actAs, createUser, form, notificationTarget, signOut, today, type TestUser } from "./helpers";

const push = vi.hoisted(() => ({ sent: [] as Array<{ endpoint: string; title: string; body: string; url: string; snooze?: boolean }> }));
vi.mock("web-push", () => ({
  setVapidDetails: () => {},
  sendNotification: async (sub: { endpoint: string }, body: string) => {
    push.sent.push({ endpoint: sub.endpoint, ...JSON.parse(body) });
    return { statusCode: 201 };
  },
}));

let quiet: TestUser;
let capped: TestUser;
let player: TestUser;
let other: TestUser;
// 20:35 em São Paulo.
const now = new Date(`${today()}T20:35:00-03:00`);

async function setPrefs(user: TestUser, patch: Partial<t.NotificationPrefs>) {
  const [p] = await db.select().from(t.profiles).where(eq(t.profiles.userId, user.id));
  await db
    .update(t.profiles)
    .set({ notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS, ...p!.notificationPrefs, ...patch } })
    .where(eq(t.profiles.userId, user.id));
}

const snoozeRequest = (body: unknown, headers: Record<string, string> = {}) =>
  snooze(new Request("https://app.test/api/push/snooze", { method: "POST", headers: { "content-type": "application/json", origin: "https://app.test", ...headers }, body: JSON.stringify(body) }));

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "chave-publica-de-teste";
  process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";
  quiet = await createUser();
  capped = await createUser();
  player = await createUser();
  other = await createUser();
  for (const [u, endpoint] of [
    [quiet, "https://push.example/silencio"],
    [capped, "https://push.example/limite"],
  ] as const) {
    await db.insert(t.pushSubscriptions).values({ userId: u.id, endpoint, p256dh: "p256dh-de-teste", auth: "auth-de-teste" });
  }
  // Hábitos e alongamento às 20:30, ainda pendentes.
  await setPrefs(quiet, { habitsTime: "20:30", stretchTime: "20:30", quietHours: true, quietStart: "20:00", quietEnd: "21:00" });
  await setPrefs(capped, { habitsTime: "20:30", stretchTime: "20:30", maxPerDay: 1 });
});

afterAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "";
  process.env.VAPID_PRIVATE_KEY = "";
  // O banco é compartilhado entre os arquivos de teste e o executor processa todas as contas:
  // sem estes aparelhos, os outros testes do executor não são afetados pela ordem de execução.
  for (const u of [quiet, capped]) {
    await db.delete(t.pushSubscriptions).where(eq(t.pushSubscriptions.userId, u.id));
    await db.delete(t.snoozedReminders).where(eq(t.snoozedReminders.userId, u.id));
  }
});

describe("notificações: silêncio, limite e adiar", () => {
  it("horário silencioso segura os lembretes do app; o limite diário corta o excesso", async () => {
    push.sent = [];
    await runReminders(now);
    expect(push.sent.filter((p) => p.endpoint.endsWith("/silencio"))).toEqual([]);
    const limited = push.sent.filter((p) => p.endpoint.endsWith("/limite"));
    expect(limited).toHaveLength(1);
    expect(limited[0]!.snooze).toBe(true); // lembretes saem com o botão "Adiar 30 min"
    // Na próxima execução, o limite continua valendo.
    push.sent = [];
    await runReminders(new Date(now.getTime() + 5 * 60_000));
    expect(push.sent.filter((p) => p.endpoint.endsWith("/limite"))).toEqual([]);
  });

  it("adiar: só para quem está logado, do próprio site e para páginas do app", async () => {
    actAs(quiet);
    const ok = await snoozeRequest({ title: "Hora de alongar", body: "5 minutos já ajudam.", url: "/recuperacao/mobilidade", tag: "alongamento" });
    expect(ok.status).toBe(200);
    const [row] = await db.select().from(t.snoozedReminders).where(eq(t.snoozedReminders.userId, quiet.id));
    expect(row!.sendAt.getTime() - Date.now()).toBeGreaterThan(29 * 60_000);
    expect((await snoozeRequest({ title: "x", body: "y", url: "https://golpe.example" })).status).toBe(400);
    expect((await snoozeRequest({ title: "x", body: "y", url: "//golpe.example" })).status).toBe(400);
    expect((await snoozeRequest({ title: "x", body: "y", url: "/hoje" }, { origin: "https://outro-site.example" })).status).toBe(403);
    signOut();
    expect((await snoozeRequest({ title: "x", body: "y", url: "/hoje" })).status).toBe(401);
    actAs(quiet);
    for (let i = 0; i < 9; i++) await snoozeRequest({ title: `Lembrete ${i}`, body: "", url: "/hoje" });
    expect((await snoozeRequest({ title: "Demais", body: "", url: "/hoje" })).status).toBe(429);
  });

  it("o agendador entrega o lembrete adiado quando vence (uma vez)", async () => {
    const waiting = async () => (await db.select().from(t.snoozedReminders)).filter((r) => r.title === "Hora de alongar");
    for (const r of await waiting()) await db.update(t.snoozedReminders).set({ sendAt: new Date(Date.now() - 60_000) }).where(eq(t.snoozedReminders.id, r.id));
    push.sent = [];
    const result = await runReminders(new Date());
    expect(result.snoozed).toBeGreaterThanOrEqual(1);
    const delivered = push.sent.find((p) => p.title === "Hora de alongar" && p.endpoint.endsWith("/silencio"));
    expect(await notificationTarget(delivered?.url)).toBe("/recuperacao/mobilidade");
    expect(await waiting()).toEqual([]);
  });

  it("preferências novas são salvas e validadas", async () => {
    actAs(player);
    const base = { gymMinutesBefore: "60", hydrationIntervalMin: "120", sleepMinutesBefore: "30", stretchTime: "21:00", habitsTime: "20:00", movementTime: "18:00" };
    expect(await updateNotificationPrefs(form({ ...base, quietHours: "on", quietStart: "22:00", quietEnd: "22:00", maxPerDay: "5" }))).toMatchObject({ ok: false });
    expect(await updateNotificationPrefs(form({ ...base, quietHours: "on", quietStart: "22:30", quietEnd: "06:30", maxPerDay: "5", weeklyReview: "on" }))).toMatchObject({ ok: true });
    const [p] = await db.select({ prefs: t.profiles.notificationPrefs }).from(t.profiles).where(eq(t.profiles.userId, player.id));
    expect(p!.prefs).toMatchObject({ quietHours: true, quietStart: "22:30", quietEnd: "06:30", maxPerDay: 5, weeklyReview: true, recovery: false });
    expect(await updateNotificationPrefs(form({ ...base, quietStart: "22:00", quietEnd: "07:00", maxPerDay: "99" }))).toMatchObject({ ok: false });
  });
});

describe("gamificação a partir dos registros", () => {
  it("totais, pontos, nível, sequência e missões — sem misturar contas", async () => {
    const d = today();
    const y = addDays(d, -1);
    await db.insert(t.workoutSessions).values([
      { userId: player.id, planName: "Treino A", date: y, status: "concluida", finishedAt: new Date() },
      { userId: player.id, planName: "Treino B", date: y, status: "concluida", finishedAt: new Date() }, // mesmo dia: conta 1
      { userId: player.id, planName: "Treino C", date: addDays(d, -3), status: "concluida", finishedAt: new Date() },
      { userId: player.id, planName: "Em andamento", date: d, status: "em_andamento" }, // não conta
    ]);
    await db.insert(t.restDays).values({ userId: player.id, date: addDays(d, -2) });
    await db.insert(t.hydrationLogs).values([
      { userId: player.id, date: d, amountMl: 1500 },
      { userId: player.id, date: d, amountMl: 600 }, // 2,1 L ≥ meta de 2 L
    ]);
    await db.insert(t.wellnessCheckins).values({ userId: player.id, date: d, energy: 4, soreness: 2, mood: 4, stress: 2 });

    const [profile] = await db.select().from(t.profiles).where(eq(t.profiles.userId, player.id));
    const totals = await getActivityTotals(player.id, profile!.hydrationGoalMl, d);
    expect(totals).toMatchObject({ workoutDays: 2, restDays: 1, waterDays: 1, checkins: 1, mobilityDays: 0 });

    const g = await getGamification(player.id, profile!, d, { min: 7, max: 9 });
    // Primeira conta dos pontos: o que a pessoa já tinha somado continua valendo, nem mais nem menos.
    expect(g.level.points).toBe(2 * 50 + 20 + 10 + 5);
    expect(g.points.total).toBe(g.level.points);
    expect(g.level.level).toBe(2);
    expect(g.streak).toBe(4); // -3 treino, -2 descanso, -1 treino, hoje água + check-in
    expect(g.missions).toHaveLength(3);
    expect(g.missions.find((m) => m.key === "agua")?.done).toBe(true);
    expect(g.achievements.find((a) => a.key === "primeiro_treino")?.unlocked).toBe(true);

    const [otherProfile] = await db.select().from(t.profiles).where(eq(t.profiles.userId, other.id));
    expect(await getActivityTotals(other.id, otherProfile!.hydrationGoalMl, d)).toMatchObject({ workoutDays: 0, restDays: 0, waterDays: 0, checkins: 0 });
  });
});
