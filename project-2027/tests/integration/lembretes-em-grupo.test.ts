import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { notificationLog, profiles, pushSubscriptions, tasks, users } from "@/lib/db/schema";
import { runReminders } from "@/lib/reminders-runner";
import { createUser, today, type TestUser } from "./helpers";
import { queriesOf } from "./queries";

const push = vi.hoisted(() => ({ sent: [] as Array<{ endpoint: string; title: string }> }));
vi.mock("web-push", () => ({
  setVapidDetails: () => {},
  sendNotification: async (sub: { endpoint: string }, body: string) => {
    push.sent.push({ endpoint: sub.endpoint, title: JSON.parse(body).title });
    return { statusCode: 201 };
  },
}));

let people: TestUser[];
const day = addDays(today(), 3);
const at = (time: string) => new Date(`${day}T${time}:07-03:00`);
const sentTo = (user: TestUser) => push.sent.filter((s) => s.endpoint.endsWith(user.id)).map((s) => s.title);

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "chave-publica-de-teste";
  process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";
  await db.delete(pushSubscriptions);
  people = [];
  for (let i = 0; i < 9; i++) people.push(await createUser());
  await db.insert(pushSubscriptions).values({ userId: people[0]!.id, endpoint: `https://push.example/${people[0]!.id}`, p256dh: "p", auth: "a" });
});

afterAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "";
  process.env.VAPID_PRIVATE_KEY = "";
  await db.delete(users).where(inArray(users.id, people.map((p) => p.id)));
});

describe("lembretes de todas as contas juntas", () => {
  it("o número de consultas não cresce com o número de contas", async () => {
    // 3h: ninguém tem nada marcado. 21h: todas têm água, hábitos ou sono a conferir.
    const reads = async (time: string, already: boolean) => {
      // Na segunda passagem do mesmo horário, os avisos já saíram: sobram só as leituras.
      if (already) await runReminders(at(time));
      const { result, queries } = await queriesOf(() => runReminders(at(time)));
      return { result, count: queries.length };
    };
    const night = await reads("03:00", false);
    const evening = await reads("20:35", true);
    await db.insert(pushSubscriptions).values(people.slice(1).map((p) => ({ userId: p.id, endpoint: `https://push.example/${p.id}`, p256dh: "p", auth: "a" })));
    const nightOfAll = await reads("03:00", false);
    const eveningOfAll = await reads("20:35", true);
    expect([night.result.users, nightOfAll.result.users]).toEqual([1, 9]);
    expect(nightOfAll.count).toBe(night.count);
    expect(eveningOfAll.count).toBe(evening.count);
    expect(night.count).toBeLessThanOrEqual(7);
  });

  it("registros estragados numa conta não param os lembretes das outras", async () => {
    await db.delete(notificationLog);
    push.sent.length = 0;
    const [healthy, brokenPrefs, brokenZone, brokenEvent] = people as [TestUser, TestUser, TestUser, TestUser];
    for (const p of people) await db.insert(tasks).values({ userId: p.id, title: "Tomar a vitamina", dueDate: day, dueTime: "15:30" });
    await db.update(profiles).set({ notificationPrefs: sql`'{"summaryItems": 5, "mealTimes": "x"}'::jsonb` }).where(eq(profiles.userId, brokenPrefs.id));
    await db.update(profiles).set({ timezone: "Lugar/Nenhum" }).where(eq(profiles.userId, brokenZone.id));
    // Um texto cifrado com uma chave que o servidor não tem: a conta só falha na hora de ler os registros.
    await db.execute(sql`insert into events (user_id, title, date, start_time, end_time, category, reminder_minutes) values (${brokenEvent.id}, ${`p27c1.semchave.${"A".repeat(45)}`}, ${day}, '15:35', '16:00', 'pessoal', 10)`);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runReminders(at("15:22"));
    expect(result).toMatchObject({ users: 8, next: null }); // a do fuso inexistente nem entra; com falhas, a próxima visita confere de novo
    for (const p of [healthy, ...people.slice(4)]) expect(sentTo(p)).toContain("Tarefa: Tomar a vitamina");
    for (const p of [brokenZone, brokenEvent]) expect(sentTo(p)).toEqual([]);
    expect(errors.mock.calls.map((c) => String(c[1]))).toEqual(expect.arrayContaining([expect.stringContaining("Lugar/Nenhum"), expect.stringContaining("Chave semchave ausente")]));
    errors.mockRestore();
  });
});
