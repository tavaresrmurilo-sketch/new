import { count, eq, inArray, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createTask } from "@/app/(app)/agenda/actions";
import { registerAction } from "@/app/(auth)/actions";
import { createShareLink } from "@/app/(app)/ajustes/actions";
import { createRecipe } from "@/app/(app)/nutricao/actions";
import { searchFoodsAction } from "@/app/(app)/nutricao/diary-actions";
import * as treino from "@/app/(app)/treino/actions";
import { saveImportedSheets } from "@/app/(app)/treino/importar/actions";
import { POST } from "@/app/api/push/snooze/route";
import { POST as saveSeries } from "@/app/api/treino/series/route";
import { instructorAddItem, instructorCreatePlan } from "@/app/instrutor/[token]/actions";
import { takeAction } from "@/lib/action-quota";
import { utcDay } from "@/lib/activity";
import { MESSAGES_PER_HOUR, takeMessage } from "@/lib/ai/engine";
import { createSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { logError } from "@/lib/errors";
import { isEnabled, setStorageBrake, storageBrake } from "@/lib/flags";
import { DAILY_LIMIT_DIGEST, LIMITS, PLAN_ITEMS_FULL, PLANS_FULL, WORKOUTS_FULL } from "@/lib/limits";
import { saveSubscription } from "@/lib/push";
import { addPersonMessage, createTicket } from "@/lib/support";
import { SUPPORT_LIMITS } from "@/lib/support-options";
import { openSessionForPlan } from "@/lib/training/session-writes";
import { actAs, burst, createUser, expectRedirect, form, freshIp, signOut, signupForm, today, type TestUser } from "./helpers";
import { request } from "./request";

/** Tetos contra abusos: uma conta (ou um link do profissional) não enche o banco nem multiplica envios. */

let A: TestUser;
const used = async (userId: string) => (await db.select().from(t.actionQuota).where(eq(t.actionQuota.userId, userId)))[0] ?? null;
const setUsed = (userId: string, n: number, date = utcDay()) =>
  db.insert(t.actionQuota).values({ userId, date, count: n }).onConflictDoUpdate({ target: t.actionQuota.userId, set: { count: n, date } });
const tasksOf = async (userId: string) => (await db.select({ n: count() }).from(t.tasks).where(eq(t.tasks.userId, userId)))[0]!.n;
const newTask = () => createTask(form({ title: "Beber água", priority: "2", category: "pessoal", repeat: "none" }));

beforeAll(async () => {
  A = await createUser({ onboarding: { importTemplates: undefined } });
});

describe("teto diário de alterações", () => {
  it("cada ação conta uma vez; a busca de alimentos, chamada a cada letra, não conta", async () => {
    actAs(A);
    await setUsed(A.id, 0);
    expect(await newTask()).toMatchObject({ ok: true });
    expect((await used(A.id))!.count).toBe(1);
    expect((await searchFoodsAction("arroz")).length).toBeGreaterThan(0);
    expect((await used(A.id))!.count).toBe(1);
  });

  it("no teto, nada mais é gravado, e o painel recebe um único aviso, sem dizer de quem", async () => {
    actAs(A);
    const alerts = () => db.select().from(t.errorLog).where(eq(t.errorLog.source, "limite"));
    await db.delete(t.errorLog).where(eq(t.errorLog.source, "limite"));
    await setUsed(A.id, LIMITS.actionsPerDay - 1);
    const before = await tasksOf(A.id);
    expect(await newTask()).toMatchObject({ ok: true });
    for (let i = 0; i < 3; i++) await expect(newTask()).rejects.toMatchObject({ digest: DAILY_LIMIT_DIGEST });
    expect(await tasksOf(A.id)).toBe(before + 1);
    const logged = await alerts();
    expect(logged).toHaveLength(1);
    expect(JSON.stringify(logged)).not.toContain(A.id);
    expect(JSON.stringify(logged)).not.toContain(A.email);
  });

  it("pedidos simultâneos não passam do teto", async () => {
    await setUsed(A.id, LIMITS.actionsPerDay - 5);
    const results = await Promise.all(Array.from({ length: 40 }, () => takeAction(A.id)));
    expect(results.filter(Boolean)).toHaveLength(5);
  });

  it("no dia seguinte volta a contar do zero, e uma conta não gasta o limite da outra", async () => {
    const other = await createUser({ onboarding: { importTemplates: undefined } });
    await setUsed(A.id, LIMITS.actionsPerDay + 50);
    expect(await takeAction(other.id)).toBe(true);
    await setUsed(A.id, LIMITS.actionsPerDay + 50, utcDay(new Date(Date.now() - 86_400_000)));
    expect(await takeAction(A.id)).toBe(true);
    expect((await used(A.id))!).toMatchObject({ count: 1, date: utcDay() });
  });

  it("textos longos pesam mais: uma conta não enche o banco com eles", async () => {
    actAs(A);
    await setUsed(A.id, 0);
    const notes = "a".repeat(2000);
    const longTask = () => createTask(form({ title: "Anotar", notes, priority: "2", category: "pessoal", repeat: "none" }));
    expect(await longTask()).toMatchObject({ ok: true });
    expect((await used(A.id))!.count).toBe(3);
    // Sem espaço para o peso do texto, nada é gravado.
    await setUsed(A.id, LIMITS.actionsPerDay - 2);
    const before = await tasksOf(A.id);
    await expect(longTask()).rejects.toMatchObject({ digest: DAILY_LIMIT_DIGEST });
    expect(await tasksOf(A.id)).toBe(before);
    await setUsed(A.id, 0);
  });

  it("banco quase cheio: o teto cai e ninguém cria conta nova; ao liberar espaço, tudo volta", async () => {
    const register = () => registerAction(signupForm());
    try {
      await setStorageBrake(true);
      expect(await storageBrake()).toBe(true);
      expect(await isEnabled("cadastro")).toBe(false);
      expect(await isEnabled("assistente")).toBe(true);
      signOut();
      request.ip = freshIp();
      expect(await register()).toMatchObject({ ok: false, error: expect.stringMatching(/cadastros/) });
      await setUsed(A.id, LIMITS.actionsPerDayOnBrake - 1);
      expect([await takeAction(A.id), await takeAction(A.id)]).toEqual([true, false]);
    } finally {
      await setStorageBrake(false);
    }
    expect(await isEnabled("cadastro")).toBe(true);
    expect(await takeAction(A.id)).toBe(true);
    request.ip = freshIp();
    await expectRedirect(register(), /./);
    await setUsed(A.id, 0);
  });

  it("o salvamento do treino ao fechar o app também respeita o teto", async () => {
    actAs(A);
    await setUsed(A.id, LIMITS.actionsPerDay);
    const body = JSON.stringify({ sessionId: crypto.randomUUID(), sets: [] });
    const send = () => saveSeries(new Request("http://localhost:3000/api/treino/series", { method: "POST", body, headers: { origin: "http://localhost:3000" } }));
    expect((await send()).status).toBe(429);
    await setUsed(A.id, 0);
    expect((await send()).status).toBe(409);
  });

  it("importar fichas conta cada exercício: uma chamada não vira milhares de linhas", async () => {
    actAs(A);
    const sheet = (n: number) => ({ name: `Ficha ${n}`, exercises: Array.from({ length: 40 }, (_, i) => ({ name: `Exercício ${n}-${i}`, scheme: [{ reps: "10", loadKg: null }], restSeconds: 60 })) });
    const payload = { sheets: Array.from({ length: 8 }, (_, n) => sheet(n)) };
    await setUsed(A.id, LIMITS.actionsPerDay - 100);
    const plans = () => db.select({ id: t.workoutPlans.id }).from(t.workoutPlans).where(eq(t.workoutPlans.userId, A.id));
    await expect(saveImportedSheets(payload)).rejects.toMatchObject({ digest: DAILY_LIMIT_DIGEST });
    expect(await plans()).toHaveLength(0);
    await setUsed(A.id, 0);
  });
});

describe("fichas e treinos", () => {
  it("no máximo 100 fichas por conta, por qualquer caminho; as que existem continuam", async () => {
    actAs(A);
    await setUsed(A.id, 0);
    const rows = await db.insert(t.workoutPlans).values(Array.from({ length: LIMITS.plans }, (_, i) => ({ userId: A.id, name: `Ficha ${i}`, sortOrder: i }))).returning({ id: t.workoutPlans.id });
    const full = { ok: false, error: PLANS_FULL };
    expect(await treino.createPlan(form({ name: "Mais uma", weekdays: [], color: "blue" }))).toEqual(full);
    expect(await treino.duplicatePlan(rows[0]!.id)).toEqual(full);
    expect(await treino.importSuggestedPlans()).toEqual(full);
    expect(await saveImportedSheets({ sheets: [{ name: "Importada", exercises: [{ name: "Supino", scheme: [{ reps: "10", loadKg: null }], restSeconds: 60 }] }] })).toEqual(full);
    expect(await db.select({ id: t.workoutPlans.id }).from(t.workoutPlans).where(eq(t.workoutPlans.userId, A.id))).toHaveLength(LIMITS.plans);
    await db.delete(t.workoutPlans).where(inArray(t.workoutPlans.id, rows.slice(1).map((r) => r.id)));
  });

  it("no máximo 60 exercícios por ficha", async () => {
    actAs(A);
    const [plan] = await db.select({ id: t.workoutPlans.id }).from(t.workoutPlans).where(eq(t.workoutPlans.userId, A.id));
    const [exercise] = await db.select({ id: t.exercises.id }).from(t.exercises).where(sql`${t.exercises.userId} is null`).limit(1);
    const items = await db
      .insert(t.workoutPlanExercises)
      .values(Array.from({ length: LIMITS.itemsPerPlan - 1 }, (_, position) => ({ planId: plan!.id, exerciseId: exercise!.id, position, sets: 3, reps: "10", restSeconds: 60 })))
      .returning({ id: t.workoutPlanExercises.id });
    const add = () => treino.addPlanItem(form({ planId: plan!.id, exerciseId: exercise!.id, sets: "3", reps: "10", restSeconds: "60" }));
    expect(await add()).toMatchObject({ ok: true });
    expect(await add()).toEqual({ ok: false, error: PLAN_ITEMS_FULL });
    expect(await treino.duplicatePlanItem(items[0]!.id)).toEqual({ ok: false, error: PLAN_ITEMS_FULL });
  });

  it("no máximo 20 treinos registrados no mesmo dia", async () => {
    await db.insert(t.workoutSessions).values(Array.from({ length: LIMITS.workoutsPerDay - 1 }, () => ({ userId: A.id, planName: "Treino livre", date: today(), status: "concluida" })));
    const last = await openSessionForPlan(A.id, null, today());
    expect(last).toMatchObject({ ok: true });
    await db.update(t.workoutSessions).set({ status: "concluida" }).where(eq(t.workoutSessions.userId, A.id));
    expect(await openSessionForPlan(A.id, null, today())).toEqual({ ok: false, error: WORKOUTS_FULL });
  });
});

describe("receitas", () => {
  it("uma receita não aceita milhares de refeições repetidas", async () => {
    const user = await createUser();
    actAs(user);
    const recipe = (slots: number) => {
      const data = form({ title: "Receita de teste", ingredients: "2 ovos", steps: "Misture tudo.", prepMinutes: "10", servings: "1" });
      for (let i = 0; i < slots; i++) data.append("slots", "almoco");
      return createRecipe(data);
    };
    expect((await recipe(5_000)).ok).toBe(false);
    expect(await db.$count(t.recipes, eq(t.recipes.userId, user.id))).toBe(0);
    await expectRedirect(recipe(1), /^\/nutricao\/receitas\//);
  });
});

describe("link do profissional", () => {
  it("tem o próprio teto por hora, e a dona da conta continua podendo alterar", async () => {
    actAs(A);
    await setUsed(A.id, 0);
    const created = await createShareLink(form({ label: "Personal", days: "30" }));
    const token = /[A-Za-z0-9_-]{43}/.exec(JSON.stringify(created))![0];
    const [link] = await db.select({ id: t.shareLinks.id }).from(t.shareLinks).where(eq(t.shareLinks.userId, A.id));
    expect(await instructorCreatePlan(token, form({ name: "Do profissional", weekdays: [], color: "blue" }))).toMatchObject({ ok: true });
    await db.insert(t.authAttempts).values(Array.from({ length: LIMITS.instructorChangesPerHour }, () => ({ key: `profissional:${link!.id}`, success: true })));
    const blocked = { ok: false, error: expect.stringMatching(/Muitas alterações seguidas/) };
    expect(await instructorCreatePlan(token, form({ name: "Outra", weekdays: [], color: "blue" }))).toMatchObject(blocked);
    expect(await instructorAddItem(token, form({}))).toMatchObject(blocked);
    expect(await newTask()).toMatchObject({ ok: true });
  });
});

describe("aparelhos", () => {
  it("até 10 aparelhos com notificações: o novo entra e sai o que não recebe nada há mais tempo", async () => {
    actAs(A);
    const endpoint = (n: number) => `https://fcm.googleapis.com/fcm/send/limite-${A.id}-${n}`;
    await db.delete(t.pushSubscriptions).where(eq(t.pushSubscriptions.userId, A.id));
    await db.insert(t.pushSubscriptions).values(
      Array.from({ length: LIMITS.pushDevices }, (_, n) => ({ userId: A.id, endpoint: endpoint(n), p256dh: "p".repeat(20), auth: "a".repeat(10), createdAt: new Date(Date.now() - (100 - n) * 86_400_000), lastSuccessAt: n === 0 ? new Date() : null })),
    );
    const [session] = await db.select({ id: t.sessions.id }).from(t.sessions).where(eq(t.sessions.userId, A.id));
    await saveSubscription({ userId: A.id, sessionId: session!.id }, { endpoint: endpoint(99), keys: { p256dh: "p".repeat(20), auth: "a".repeat(10) } }, "teste");
    const kept = (await db.select({ endpoint: t.pushSubscriptions.endpoint }).from(t.pushSubscriptions).where(eq(t.pushSubscriptions.userId, A.id))).map((r) => r.endpoint);
    expect(kept).toHaveLength(LIMITS.pushDevices);
    expect(kept).toContain(endpoint(99));
    expect(kept).toContain(endpoint(0)); // antigo, mas recebeu um aviso agora
    expect(kept).not.toContain(endpoint(1));
  });

  it("até 20 aparelhos conectados: entrar em mais um encerra o que está há mais tempo sem uso", async () => {
    const user = await createUser({ onboarding: { importTemplates: undefined } });
    await db.delete(t.sessions).where(eq(t.sessions.userId, user.id));
    const rows = await db
      .insert(t.sessions)
      .values(Array.from({ length: LIMITS.sessions }, (_, n) => ({ userId: user.id, tokenHash: `limite-${user.id}-${n}`, expiresAt: new Date(Date.now() + 86_400_000), lastSeenAt: new Date(Date.now() - (n + 1) * 60_000) })))
      .returning({ id: t.sessions.id });
    request.cookies.clear();
    await createSession(user.id);
    const left = (await db.select({ id: t.sessions.id }).from(t.sessions).where(eq(t.sessions.userId, user.id))).map((r) => r.id);
    expect(left).toHaveLength(LIMITS.sessions);
    expect(left).not.toContain(rows.at(-1)!.id);
    expect(left).toContain(rows[0]!.id);
  });
});

describe("rajadas: pedidos ao mesmo tempo não passam do limite", () => {
  const BASE = "http://localhost:3000";
  const snooze = (body: unknown) => POST(new Request(`${BASE}/api/push/snooze`, { method: "POST", body: JSON.stringify(body), headers: { origin: BASE } }));

  it("adiar lembretes: no máximo 10 esperando", async () => {
    const user = await createUser();
    actAs(user);
    const waiting = () => db.$count(t.snoozedReminders, eq(t.snoozedReminders.userId, user.id));
    for (let i = 0; i < 9; i++) expect((await snooze({ title: `Lembrete ${i}`, body: "x", url: "/hoje" })).status).toBe(200);
    expect(await waiting()).toBe(9);
    const statuses = (await burst(40, (i) => snooze({ title: `Rajada ${i}`, body: "x", url: "/hoje" }))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 429)).toHaveLength(39);
    expect(await waiting()).toBe(10);
  });

  it("assistente: 60 mensagens por hora, mesmo apagando as conversas, e cada conta tem o seu limite", async () => {
    const [user, other] = [await createUser(), await createUser()];
    expect((await burst(100, () => takeMessage(user.id))).filter(Boolean)).toHaveLength(MESSAGES_PER_HOUR);
    await db.delete(t.aiConversations).where(eq(t.aiConversations.userId, user.id));
    expect(await takeMessage(user.id)).toBe(false);
    expect(await takeMessage(other.id)).toBe(true);
  });

  it("suporte: solicitações e mensagens por dia", async () => {
    const user = await createUser();
    const ticket = { kind: "duvida", subject: "Assunto", body: "Uma dúvida de teste.", area: null, device: null, appVersion: null } as const;
    const opened = await burst(20, () => createTicket(user.id, ticket));
    const ids = opened.flatMap((r) => (r.ok ? [r.data.id] : []));
    expect(ids).toHaveLength(SUPPORT_LIMITS.ticketsPerDay);
    const sent = await burst(SUPPORT_LIMITS.messagesPerDay + 15, () => addPersonMessage(user.id, ids[0]!, "Mais um detalhe."));
    // As que abriram as solicitações também contam.
    expect(sent.filter((r) => r.ok)).toHaveLength(SUPPORT_LIMITS.messagesPerDay - SUPPORT_LIMITS.ticketsPerDay);
    await db.delete(t.supportTickets).where(eq(t.supportTickets.userId, user.id));
  });

  it("caractere nulo no texto não derruba o pedido: é descartado", async () => {
    const user = await createUser({ onboarding: { importTemplates: undefined } });
    actAs(user);
    expect((await snooze({ title: "Trei\0no", body: "\0", url: "/hoje", tag: "a\0b" })).status).toBe(200);
    expect(await db.select({ tag: t.snoozedReminders.tag }).from(t.snoozedReminders).where(eq(t.snoozedReminders.userId, user.id))).toEqual([{ tag: "ab" }]);
    expect(await createTask(form({ title: "Beber\0 água", priority: "2", category: "pessoal", repeat: "none" }))).toMatchObject({ ok: true });
    expect(await db.select({ title: t.tasks.title }).from(t.tasks).where(eq(t.tasks.userId, user.id))).toEqual([{ title: "Beber água" }]);
  });
});

describe("registro de erros", () => {
  it("uma rajada de erros provocados não lota a tabela", async () => {
    const mark = `rajada-${crypto.randomUUID().slice(0, 8)}`;
    await Promise.all(Array.from({ length: 200 }, () => logError(mark, new Error("provocado"))));
    const [row] = await db.select({ n: count() }).from(t.errorLog).where(eq(t.errorLog.source, mark));
    // Os arquivos de teste dividem o banco: a rajada não pode virar um incidente em outro teste.
    await db.delete(t.errorLog).where(eq(t.errorLog.source, mark));
    expect(row!.n).toBeLessThanOrEqual(30);
  });
});
