import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { restoreReminderToday, skipReminderToday, snoozeReminderToday } from "@/app/(app)/ajustes/lembretes/actions";
import { db } from "@/lib/db";
import { notificationLog, profiles, pushSubscriptions, snoozedReminders, users } from "@/lib/db/schema";
import { runReminders } from "@/lib/reminders-runner";
import { getTodayReminders } from "@/lib/reminders-today";
import { actAs, createUser, today, type TestUser } from "./helpers";

const push = vi.hoisted(() => ({ sent: [] as Array<{ endpoint: string; title: string }> }));
vi.mock("web-push", () => ({
  setVapidDetails: () => {},
  sendNotification: async (sub: { endpoint: string }, body: string) => {
    push.sent.push({ endpoint: sub.endpoint, ...JSON.parse(body) });
    return { statusCode: 201 };
  },
}));

let person: TestUser;
let other: TestUser;
const at = (hhmm: string) => new Date(`${today()}T${hhmm}:00-03:00`);

async function owner(user: TestUser) {
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
  const [account] = await db.select({ birthDate: users.birthDate }).from(users).where(eq(users.id, user.id));
  return { profile: profile!, birthDate: account!.birthDate };
}

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "chave-publica-de-teste";
  process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";
  person = await createUser();
  other = await createUser();
  for (const u of [person, other]) {
    await db.insert(pushSubscriptions).values({ userId: u.id, endpoint: `https://push.example/${u.id}`, p256dh: "p", auth: "a" });
    const [p] = await db.select().from(profiles).where(eq(profiles.userId, u.id));
    await db.update(profiles).set({ notificationPrefs: { ...p!.notificationPrefs, habitsTime: "20:30", maxPerDay: 0 } }).where(eq(profiles.userId, u.id));
  }
});

afterAll(async () => {
  for (const user of [person, other]) if (user) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id));
  process.env.VAPID_PUBLIC_KEY = "";
  process.env.VAPID_PRIVATE_KEY = "";
});

describe("lembretes de hoje: pular, adiar e desfazer", () => {
  it("lista os lembretes do dia com o estado de cada um", async () => {
    const list = await getTodayReminders(await owner(person), at("12:00"));
    expect(list.items.length).toBeGreaterThan(0);
    const habit = list.items.find((i) => i.key.includes("habitos"));
    expect(habit?.time).toBe("20:30");
    expect(habit?.status).toBe("proximo");
    expect(list.items.every((i, n) => n === 0 || list.items[n - 1]!.at <= i.at)).toBe(true);
  });

  it("pulado hoje não sai; adiado sai no novo horário, uma vez; outras contas não mudam", async () => {
    const mine = await owner(person);
    const habitKey = (await getTodayReminders(mine, at("12:00"))).items.find((i) => i.key.includes("habitos"))!.key;
    await db.insert(notificationLog).values({ userId: person.id, key: habitKey, status: "pulado" });

    push.sent = [];
    await runReminders(at("20:35"));
    expect(push.sent.filter((s) => s.endpoint.endsWith(person.id) && s.title.match(/hábito/i))).toEqual([]);
    expect(push.sent.filter((s) => s.endpoint.endsWith(other.id)).length).toBeGreaterThan(0);
    expect((await getTodayReminders(mine, at("20:40"))).items.find((i) => i.key === habitKey)?.status).toBe("pulado");

    // Adiar outro lembrete do dia (ex.: o da noite) para mais tarde.
    const later = (await getTodayReminders(mine, at("12:00"))).items.find((i) => i.status === "proximo" && i.at >= 13 * 60 && !i.key.includes("habitos"))!;
    await db.insert(notificationLog).values({ userId: person.id, key: later.key, status: "adiado" });
    await db.insert(snoozedReminders).values({ userId: person.id, title: later.title, body: later.body, url: later.url, tag: later.tag, reminderKey: later.key, sendAt: at("22:10") });
    const snoozed = (await getTodayReminders(mine, at("21:00"))).items.find((i) => i.key === later.key)!;
    expect(snoozed.status).toBe("adiado");
    expect(snoozed.snoozedTo).toBe("22:10");

    push.sent = [];
    await runReminders(at("22:15"));
    expect(push.sent.filter((s) => s.endpoint.endsWith(person.id) && s.title === later.title)).toHaveLength(1);
    push.sent = [];
    await runReminders(at("22:30"));
    expect(push.sent.filter((s) => s.endpoint.endsWith(person.id) && s.title === later.title)).toHaveLength(0);
    expect((await getTodayReminders(mine, at("22:30"))).items.find((i) => i.key === later.key)?.status).toBe("enviado");
  });

  it("ações na tela: validam o lembrete no servidor e só mexem na própria conta", async () => {
    actAs(other);
    const mine = await owner(other);
    const list = await getTodayReminders(mine);
    const target = list.items.find((i) => i.status === "proximo" || i.status === "perdido");
    expect(await skipReminderToday("chave-que-nao-existe")).toEqual({ ok: false, error: "Esse lembrete não está na lista de hoje." });
    if (!target) return; // fim do dia: nada mais a ajustar hoje
    expect(await skipReminderToday(target.key)).toMatchObject({ ok: true });
    const [row] = await db.select().from(notificationLog).where(and(eq(notificationLog.userId, other.id), eq(notificationLog.key, target.key)));
    expect(row?.status).toBe("pulado");
    expect(await skipReminderToday(target.key)).toEqual({ ok: false, error: "Esse lembrete já foi ajustado hoje." });
    expect(await restoreReminderToday(target.key)).toEqual({ ok: true, message: "Lembrete restaurado." });
    const after = await db.select().from(notificationLog).where(and(eq(notificationLog.userId, other.id), eq(notificationLog.key, target.key)));
    expect(after).toEqual([]);

    const snooze = await snoozeReminderToday(target.key, 30);
    if (snooze.ok) {
      const [s] = await db.select().from(snoozedReminders).where(and(eq(snoozedReminders.userId, other.id), eq(snoozedReminders.reminderKey, target.key)));
      expect(s).toBeTruthy();
      expect(await restoreReminderToday(target.key)).toMatchObject({ ok: true });
      expect(await db.select().from(snoozedReminders).where(eq(snoozedReminders.reminderKey, target.key))).toEqual([]);
    } else {
      expect(snooze.error).toMatch(/hora de dormir/);
    }
    expect(await snoozeReminderToday(target.key, 45 as 30)).toMatchObject({ ok: false });
  });
});
