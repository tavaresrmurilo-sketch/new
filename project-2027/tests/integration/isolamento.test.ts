import { asc, eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as agenda from "@/app/(app)/agenda/actions";
import * as ajustes from "@/app/(app)/ajustes/actions";
import * as assistente from "@/app/(app)/assistente/actions";
import * as evolucao from "@/app/(app)/evolucao/actions";
import * as nutricao from "@/app/(app)/nutricao/actions";
import * as diario from "@/app/(app)/nutricao/diary-actions";
import * as recuperacao from "@/app/(app)/recuperacao/actions";
import * as treino from "@/app/(app)/treino/actions";
import { GET as exportData } from "@/app/api/export/route";
import * as profissional from "@/app/instrutor/[token]/actions";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { addDays } from "@/lib/dates";
import { hashShareToken, newShareToken } from "@/lib/share-links";
import { actAs, createUser, expectRedirect, form, redirectTarget, today, type TestUser } from "./helpers";

let A: TestUser;
let B: TestUser;
let C: TestUser;
const b: Record<string, string> = {};
let bLinkToken = "";

/** Tudo o que pertence a uma conta, em ordem estável (para comparar antes/depois). */
async function snapshot(userId: string) {
  const plans = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, userId)).orderBy(asc(t.workoutPlans.id));
  const sessions = await db.select().from(t.workoutSessions).where(eq(t.workoutSessions.userId, userId)).orderBy(asc(t.workoutSessions.id));
  const planIds = plans.map((p) => p.id);
  const sessionIds = sessions.map((s) => s.id);
  return {
    user: await db.select().from(t.users).where(eq(t.users.id, userId)),
    profile: await db.select().from(t.profiles).where(eq(t.profiles.userId, userId)),
    authSessions: await db.select().from(t.sessions).where(eq(t.sessions.userId, userId)).orderBy(asc(t.sessions.id)),
    tasks: await db.select().from(t.tasks).where(eq(t.tasks.userId, userId)),
    events: await db.select().from(t.events).where(eq(t.events.userId, userId)),
    habits: await db.select().from(t.habits).where(eq(t.habits.userId, userId)).orderBy(asc(t.habits.id)),
    habitLogs: await db.select().from(t.habitLogs).where(eq(t.habitLogs.userId, userId)).orderBy(asc(t.habitLogs.date)),
    exercises: await db.select().from(t.exercises).where(eq(t.exercises.userId, userId)),
    plans,
    planItems: planIds.length ? await db.select().from(t.workoutPlanExercises).where(inArray(t.workoutPlanExercises.planId, planIds)).orderBy(asc(t.workoutPlanExercises.id)) : [],
    sessions,
    sets: sessionIds.length ? await db.select().from(t.workoutSets).where(inArray(t.workoutSets.sessionId, sessionIds)).orderBy(asc(t.workoutSets.id)) : [],
    recipes: await db.select().from(t.recipes).where(eq(t.recipes.userId, userId)),
    favorites: await db.select().from(t.recipeFavorites).where(eq(t.recipeFavorites.userId, userId)),
    pantry: await db.select().from(t.pantryItems).where(eq(t.pantryItems.userId, userId)),
    shopping: await db.select().from(t.shoppingItems).where(eq(t.shoppingItems.userId, userId)),
    meals: await db.select().from(t.meals).where(eq(t.meals.userId, userId)),
    records: await db.select().from(t.personalRecords).where(eq(t.personalRecords.userId, userId)),
    goals: await db.select().from(t.goals).where(eq(t.goals.userId, userId)),
    journal: await db.select().from(t.journalEntries).where(eq(t.journalEntries.userId, userId)),
    sleep: await db.select().from(t.sleepLogs).where(eq(t.sleepLogs.userId, userId)),
    water: await db.select().from(t.hydrationLogs).where(eq(t.hydrationLogs.userId, userId)),
    foodDiary: await db.select().from(t.foodEntries).where(eq(t.foodEntries.userId, userId)),
    rest: await db.select().from(t.restDays).where(eq(t.restDays.userId, userId)),
    mobility: await db.select().from(t.mobilityLogs).where(eq(t.mobilityLogs.userId, userId)),
    conversations: await db.select().from(t.aiConversations).where(eq(t.aiConversations.userId, userId)),
    messages: await db.select().from(t.aiMessages).where(eq(t.aiMessages.userId, userId)),
    pending: await db.select().from(t.aiPendingActions).where(eq(t.aiPendingActions.userId, userId)),
    links: await db.select().from(t.shareLinks).where(eq(t.shareLinks.userId, userId)),
  };
}

/** Cria dados em todas as áreas para a conta (direto no banco). */
async function seed(user: TestUser, out: Record<string, string>) {
  const d = today();
  const uid = user.id;
  const [libExercise] = await db.select().from(t.exercises).where(eq(t.exercises.slug, "agachamento-goblet"));
  out.libExercise = libExercise!.id;
  out.libExercise2 = (await db.select().from(t.exercises).where(eq(t.exercises.slug, "agachamento-peso-corporal")))[0]!.id;
  out.task = (await db.insert(t.tasks).values({ userId: uid, title: "Tarefa privada", dueDate: d }).returning())[0]!.id;
  out.event = (await db.insert(t.events).values({ userId: uid, title: "Consulta médica", date: d, startTime: "10:00" }).returning())[0]!.id;
  const [habit] = await db.select().from(t.habits).where(eq(t.habits.userId, uid)).limit(1);
  out.habit = habit!.id;
  await db.insert(t.habitLogs).values({ habitId: habit!.id, userId: uid, date: d });
  out.exercise = (await db.insert(t.exercises).values({ userId: uid, name: "Exercício próprio", muscleGroup: "pernas", category: "forca" }).returning())[0]!.id;
  const [plan] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, uid)).orderBy(asc(t.workoutPlans.sortOrder)).limit(1);
  out.plan = plan!.id;
  const items = await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.planId, plan!.id)).orderBy(asc(t.workoutPlanExercises.position));
  out.planItem = items[0]!.id;
  out.session = (await db.insert(t.workoutSessions).values({ userId: uid, planName: "Treino livre", date: d }).returning())[0]!.id;
  out.set = (await db.insert(t.workoutSets).values({ sessionId: out.session, exerciseId: libExercise!.id, setNumber: 1, targetReps: "10" }).returning())[0]!.id;
  out.recipe = (
    await db
      .insert(t.recipes)
      .values({ userId: uid, title: "Receita secreta da família", slots: ["almoco"], ingredients: [{ key: "arroz", name: "arroz", quantity: "1 xícara" }], steps: ["Cozinhe."], substitutions: [], source: "usuario" })
      .returning()
  )[0]!.id;
  await db.insert(t.recipeFavorites).values({ userId: uid, recipeId: out.recipe });
  out.pantry = (await db.insert(t.pantryItems).values({ userId: uid, name: "Iogurte", normalized: "iogurte" }).returning())[0]!.id;
  out.shopping = (await db.insert(t.shoppingItems).values({ userId: uid, name: "Aveia", normalized: "aveia" }).returning())[0]!.id;
  out.meal = (await db.insert(t.meals).values({ userId: uid, date: d, slot: "almoco", title: "Receita secreta da família", recipeId: out.recipe }).returning())[0]!.id;
  out.record = (await db.insert(t.personalRecords).values({ userId: uid, name: "Supino", value: 40, date: d }).returning())[0]!.id;
  out.goal = (await db.insert(t.goals).values({ userId: uid, title: "Correr 5 km", targetValue: 5, currentValue: 2, unit: "km" }).returning())[0]!.id;
  out.journal = (await db.insert(t.journalEntries).values({ userId: uid, date: d, content: "Anotação íntima" }).returning())[0]!.id;
  out.sleep = (await db.insert(t.sleepLogs).values({ userId: uid, date: d, bedtime: "23:00", wakeTime: "07:00", durationMin: 480 }).returning())[0]!.id;
  out.water = (await db.insert(t.hydrationLogs).values({ userId: uid, date: d, amountMl: 300 }).returning())[0]!.id;
  out.foodEntry = (await db.insert(t.foodEntries).values({ userId: uid, date: d, slot: "almoco", source: "taco", foodRef: "3", name: "Arroz, tipo 1, cozido", quantityG: 100, kcal: 128 }).returning())[0]!.id;
  out.rest = (await db.insert(t.restDays).values({ userId: uid, date: addDays(d, 1) }).returning())[0]!.id;
  out.mobility = (await db.insert(t.mobilityLogs).values({ userId: uid, date: d, routineSlug: "pescoco-e-ombros", durationMin: 8 }).returning())[0]!.id;
  out.conversation = (await db.insert(t.aiConversations).values({ userId: uid, title: "Conversa privada" }).returning())[0]!.id;
  await db.insert(t.aiMessages).values({ conversationId: out.conversation, userId: uid, role: "user", content: "Pergunta pessoal" });
  out.pending = (
    await db
      .insert(t.aiPendingActions)
      .values({ userId: uid, conversationId: out.conversation, type: "criar_tarefa", payload: { title: "x" }, summary: "Criar tarefa" })
      .returning()
  )[0]!.id;
  const token = newShareToken();
  out.link = (await db.insert(t.shareLinks).values({ userId: uid, tokenHash: hashShareToken(token), label: "Personal", expiresAt: new Date(Date.now() + 86_400_000) }).returning())[0]!.id;
  const [session] = await db.select().from(t.sessions).where(eq(t.sessions.userId, uid)).limit(1);
  out.authSession = session!.id;
  return token;
}

/** Roda a ação e devolve o resultado (ou o destino do redirecionamento). */
async function settle(run: Promise<unknown>): Promise<unknown> {
  try {
    return await run;
  } catch (error) {
    const target = redirectTarget(error);
    if (target === null) throw error;
    return { redirect: target };
  }
}

const notFound = { ok: false };

beforeAll(async () => {
  A = await createUser();
  B = await createUser({ onboarding: { trainingPlace: "casa", experienceLevel: "intermediario" } });
  bLinkToken = await seed(B, b);
});

describe("isolamento entre contas", () => {
  it("nenhuma ação da conta A altera ou apaga dados da conta B, mesmo com os ids certos", async () => {
    const before = await snapshot(B.id);
    actAs(A);
    const d = today();
    const attacks: Array<[string, () => Promise<unknown>, unknown?]> = [
      // Agenda, tarefas e hábitos
      ["updateEvent", () => agenda.updateEvent(form({ id: b.event, title: "invadido", category: "pessoal", date: d, recurrence: "none" })), notFound],
      ["deleteEvent", () => agenda.deleteEvent(b.event), notFound],
      ["updateTask", () => agenda.updateTask(form({ id: b.task, title: "invadido", priority: "2", category: "pessoal", repeat: "none" })), notFound],
      ["toggleTask", () => agenda.toggleTask(b.task, true)],
      ["deleteTask", () => agenda.deleteTask(b.task)],
      ["updateHabit", () => agenda.updateHabit(form({ id: b.habit, name: "invadido", targetDays: ["1"] }))],
      ["archiveHabit", () => agenda.archiveHabit(b.habit)],
      ["toggleHabit", () => agenda.toggleHabit(b.habit, d, false), notFound],
      // Alimentação
      ["updatePantryItem", () => nutricao.updatePantryItem(form({ id: b.pantry, name: "invadido", location: "geladeira" })), notFound],
      ["deletePantryItem", () => nutricao.deletePantryItem(b.pantry)],
      ["pantryToShopping", () => nutricao.pantryToShopping(b.pantry), notFound],
      ["toggleShoppingItem", () => nutricao.toggleShoppingItem(b.shopping, true)],
      ["deleteShoppingItem", () => nutricao.deleteShoppingItem(b.shopping)],
      ["setMealStatus", () => nutricao.setMealStatus(b.meal, "pulada")],
      ["deleteMeal", () => nutricao.deleteMeal(b.meal)],
      ["deleteRecipe", () => nutricao.deleteRecipe(b.recipe), notFound],
      ["toggleFavorite(off)", () => nutricao.toggleFavorite(b.recipe, false)],
      // Treino
      ["saveSet", () => treino.saveSet(b.set, { reps: "99", loadKg: "200" }, true), notFound],
      ["addSet", () => treino.addSet(b.session, b.libExercise), notFound],
      ["removeSet", () => treino.removeSet(b.set), notFound],
      ["addExerciseToSession", () => treino.addExerciseToSession(form({ sessionId: b.session, exerciseId: b.libExercise, sets: "3" })), notFound],
      ["finishSession", () => treino.finishSession(form({ sessionId: b.session, perceivedEffort: "5" })), notFound],
      ["discardSession", () => treino.discardSession(b.session), notFound],
      ["deleteSession", () => treino.deleteSession(b.session), notFound],
      ["updatePlan", () => treino.updatePlan(form({ id: b.plan, name: "invadido", weekdays: ["1"] })), notFound],
      ["togglePlanActive", () => treino.togglePlanActive(b.plan, false), notFound],
      ["deletePlan", () => treino.deletePlan(b.plan), notFound],
      ["addPlanItem", () => treino.addPlanItem(form({ planId: b.plan, exerciseId: b.libExercise, sets: "3", reps: "10", restSeconds: "60" })), notFound],
      ["updatePlanItem", () => treino.updatePlanItem(form({ id: b.planItem, sets: "9", reps: "1", restSeconds: "0" })), notFound],
      ["movePlanItem", () => treino.movePlanItem(b.planItem, "down"), notFound],
      ["removePlanItem", () => treino.removePlanItem(b.planItem), notFound],
      ["archiveExercise", () => treino.archiveExercise(b.exercise), notFound],
      ["duplicatePlan", () => treino.duplicatePlan(b.plan), notFound],
      ["replacePlanItemExercise", () => treino.replacePlanItemExercise(form({ id: b.planItem, exerciseId: b.libExercise })), notFound],
      ["replaceSessionExercise", () => treino.replaceSessionExercise(b.session, b.libExercise, 0, b.libExercise2), notFound],
      ["applySuggestedLoad", () => treino.applySuggestedLoad(b.session, b.libExercise, 0, 50), notFound],
      ["reorderPlans", () => treino.reorderPlans([b.plan])],
      // Evolução
      ["deleteRecord", () => evolucao.deleteRecord(b.record)],
      ["updateGoal", () => evolucao.updateGoal(form({ id: b.goal, title: "invadido", category: "saude" })), notFound],
      ["updateGoalProgress", () => evolucao.updateGoalProgress(form({ id: b.goal, currentValue: "99" }))],
      ["setGoalStatus", () => evolucao.setGoalStatus(b.goal, "concluida")],
      ["deleteGoal", () => evolucao.deleteGoal(b.goal)],
      ["saveJournal", () => evolucao.saveJournal(form({ id: b.journal, date: d, content: "invadido" })), notFound],
      ["deleteJournal", () => evolucao.deleteJournal(b.journal)],
      // Sono, água e recuperação
      ["deleteWater", () => recuperacao.deleteWater(b.water)],
      ["deleteFoodEntry", () => diario.deleteFoodEntry(b.foodEntry), notFound],
      ["deleteSleep", () => recuperacao.deleteSleep(b.sleep)],
      ["removeRestDay", () => recuperacao.removeRestDay(b.rest)],
      ["deleteMobilityLog", () => recuperacao.deleteMobilityLog(b.mobility)],
      // Conta, links e assistente
      ["revokeSession", () => ajustes.revokeSession(b.authSession)],
      ["revokeShareLink", () => ajustes.revokeShareLink(b.link), notFound],
      ["confirmAssistantAction", () => assistente.confirmAssistantAction(b.pending), notFound],
      ["cancelAssistantAction", () => assistente.cancelAssistantAction(b.pending), notFound],
      ["deleteConversation", () => assistente.deleteConversation(b.conversation)],
    ];
    for (const [name, run, expected] of attacks) {
      const result = await settle(run());
      if (expected) expect(result, name).toMatchObject(expected);
      expect(result, `${name} não pode redirecionar para uma página de sucesso`).not.toHaveProperty("redirect");
    }
    expect(await snapshot(B.id)).toEqual(before);
  });

  it("A não consegue usar, favoritar nem copiar a receita particular de B", async () => {
    actAs(A);
    expect(await nutricao.toggleFavorite(b.recipe, true)).toMatchObject(notFound);
    expect(await nutricao.planRecipeQuick(today(), "almoco", b.recipe)).toMatchObject(notFound);
    expect(await nutricao.addMissingToShopping(b.recipe)).toMatchObject(notFound);
    expect(await nutricao.planMeal(form({ date: today(), slot: "jantar", recipeId: b.recipe }))).toMatchObject(notFound);
    const mine = await snapshot(A.id);
    expect(mine.favorites).toHaveLength(0);
    expect(mine.meals.some((m) => m.recipeId === b.recipe)).toBe(false);
    expect(mine.shopping.some((s) => s.sourceRecipeId === b.recipe)).toBe(false);
  });

  it("A não inicia treino com a ficha de B nem usa exercício próprio de B", async () => {
    actAs(A);
    expect(await settle(treino.startSession(b.plan))).toMatchObject(notFound);
    const [aPlan] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, A.id)).limit(1);
    expect(await treino.addPlanItem(form({ planId: aPlan!.id, exerciseId: b.exercise, sets: "3", reps: "10", restSeconds: "60" }))).toEqual({
      ok: false,
      error: "Exercício não encontrado.",
    });
    expect((await snapshot(A.id)).sessions).toHaveLength(0);
  });

  it("ids malformados são recusados sem erro de banco", async () => {
    actAs(A);
    for (const run of [
      () => treino.addSet("x", "y"),
      () => treino.removeSet("'; drop table users; --"),
      () => treino.discardSession("123"),
      () => treino.deleteSession(""),
      () => treino.archiveExercise("nao-e-uuid"),
      () => treino.reorderPlans(["nao-e-uuid"]),
      () => nutricao.deleteMeal("abc"),
      () => agenda.deleteEvent("abc"),
    ]) {
      expect(await settle(run())).toMatchObject({ ok: false });
    }
  });

  it("a exportação de dados (LGPD) devolve só a conta logada", async () => {
    actAs(A);
    const response = await exportData();
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain(A.email);
    expect(text).not.toContain(B.email);
    expect(text).not.toContain(B.id);
    for (const [key, id] of Object.entries(b)) if (key !== "libExercise") expect(text, key).not.toContain(id);
    expect(text).not.toMatch(/passwordHash|tokenHash|refreshToken|accessToken|p256dh|endpoint|secretEnc|codeHash/);
    // Portabilidade completa: uso, aparelhos, plano e conexão com o Google também vão no arquivo.
    const data = JSON.parse(text) as { usage: { features: unknown[] }; devices: { signedIn: unknown[] }; plan: { current: string }; googleCalendar: unknown };
    expect(data.usage.features).toContainEqual(expect.objectContaining({ feature: "exportacao" }));
    expect(data.devices.signedIn.length).toBeGreaterThan(0);
    expect(data.plan.current).toBe("free");
    expect(data.googleCalendar).toBeNull();
  });

  it("o link do profissional só alcança as fichas de quem o criou", async () => {
    actAs(A);
    const created = await ajustes.createShareLink(form({ label: "Personal da A", days: "7" }));
    expect(created.ok).toBe(true);
    const token = (created as { data: { token: string } }).data.token;
    const before = await snapshot(B.id);

    const attacks = [
      profissional.instructorUpdatePlan(token, form({ id: b.plan, name: "invadido", weekdays: ["1"] })),
      profissional.instructorAddItem(token, form({ planId: b.plan, exerciseId: b.libExercise, sets: "3", reps: "10", restSeconds: "60" })),
      profissional.instructorUpdateItem(token, form({ id: b.planItem, sets: "9", reps: "1", restSeconds: "0" })),
      profissional.instructorRemoveItem(token, b.planItem),
      profissional.instructorMoveItem(token, b.planItem, "down"),
      profissional.instructorReplaceItem(token, form({ id: b.planItem, exerciseId: b.libExercise2 })),
    ];
    for (const attack of attacks) expect(await attack).toMatchObject({ ok: false });
    expect(await snapshot(B.id)).toEqual(before);

    // Na ficha da própria A, o link funciona e registra quem alterou.
    const [aPlan] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, A.id)).limit(1);
    expect(await profissional.instructorUpdatePlan(token, form({ id: aPlan!.id, name: "Ficha revisada", weekdays: ["2", "4"] }))).toMatchObject({ ok: true });
    const [updated] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.id, aPlan!.id));
    expect(updated).toMatchObject({ name: "Ficha revisada", weekdays: [2, 4], updatedBy: "instrutor", updatedByName: "Personal da A" });

    // O link de B não serve para mexer nas fichas de A, e um link revogado para na hora.
    expect(await profissional.instructorUpdatePlan(bLinkToken, form({ id: aPlan!.id, name: "x", weekdays: ["1"] }))).toMatchObject({ ok: false });
    const [link] = await db.select().from(t.shareLinks).where(eq(t.shareLinks.userId, A.id));
    actAs(A);
    expect(await ajustes.revokeShareLink(link!.id)).toMatchObject({ ok: true });
    expect(await profissional.instructorUpdatePlan(token, form({ id: aPlan!.id, name: "Depois de revogado", weekdays: ["1"] }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/revogado/),
    });
  });

  it("excluir a conta apaga tudo dela e nada das outras", async () => {
    C = await createUser();
    const c: Record<string, string> = {};
    await seed(C, c);
    const bBefore = await snapshot(B.id);
    actAs(C);
    expect(await ajustes.deleteAccount(form({ password: "errada-123", confirmation: "EXCLUIR" }))).toEqual({ ok: false, error: "Senha incorreta." });
    expect(await ajustes.deleteAccount(form({ password: C.password, confirmation: "apagar" }))).toMatchObject({ ok: false });
    await expectRedirect(ajustes.deleteAccount(form({ password: C.password, confirmation: "excluir" })), "/entrar?conta=excluida");

    const after = await snapshot(C.id);
    for (const [table, rows] of Object.entries(after)) expect(rows, table).toHaveLength(0);
    expect(await db.select().from(t.workoutSets).where(eq(t.workoutSets.id, c.set!))).toHaveLength(0);
    expect(await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.id, c.planItem!))).toHaveLength(0);
    expect(await snapshot(B.id)).toEqual(bBefore);
  });
});
