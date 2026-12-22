import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as agenda from "@/app/(app)/agenda/actions";
import * as ajustes from "@/app/(app)/ajustes/actions";
import * as assistente from "@/app/(app)/assistente/actions";
import * as evolucao from "@/app/(app)/evolucao/actions";
import * as nutricao from "@/app/(app)/nutricao/actions";
import * as diario from "@/app/(app)/nutricao/diary-actions";
import * as recuperacao from "@/app/(app)/recuperacao/actions";
import * as treino from "@/app/(app)/treino/actions";
import { POST as assistantPost } from "@/app/api/assistant/route";
import { GET as exportData } from "@/app/api/export/route";
import { POST as snoozePost } from "@/app/api/push/snooze/route";
import { POST as seriesPost } from "@/app/api/treino/series/route";
import * as profissional from "@/app/instrutor/[token]/actions";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { hashShareToken } from "@/lib/share-links";
import { actAs, createUser, expectRedirect, form, redirectTarget, today, type TestUser } from "./helpers";
import { everythingOf, PRIVATE_TEXTS, seed } from "./private-data";

let A: TestUser;
let B: TestUser;
let C: TestUser;
const b: Record<string, string> = {};
let bLinkToken = "";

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

/** Ações da conta A com os ids da conta B, e o resultado esperado quando a tela mostra um erro. */
const attacks = (d: string): Array<[string, () => Promise<unknown>, unknown?]> => [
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
  ["correctSessionDuration", () => treino.correctSessionDuration(form({ sessionId: b.session, minutes: "30" })), notFound],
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

beforeAll(async () => {
  A = await createUser();
  B = await createUser({ onboarding: { trainingPlace: "casa", experienceLevel: "intermediario" } });
  bLinkToken = await seed(B, b);
});

describe("isolamento entre contas", () => {
  it("nenhuma ação da conta A altera ou apaga dados da conta B, mesmo com os ids certos", async () => {
    const before = await everythingOf(B.id);
    actAs(A);
    for (const [name, run, expected] of attacks(today())) {
      const result = await settle(run());
      if (expected) expect(result, name).toMatchObject(expected);
      expect(result, `${name} não pode redirecionar para uma página de sucesso`).not.toHaveProperty("redirect");
    }
    expect(await everythingOf(B.id)).toEqual(before);
  });

  /** Uma ação nova que receba um id pelo formulário precisa entrar na lista de ataques. */
  it("toda ação que recebe um id por formulário está no teste acima", () => {
    const attacked = new Set(attacks(today()).map(([name]) => name.replace(/\(.*/, "")));
    const withId: string[] = [];
    for (const file of globSync("src/app/**/*actions.ts").filter((f) => !/\/admin\/|\(auth\)|\/familia\/|\/instrutor\//.test(f))) {
      const source = readFileSync(file, "utf8");
      const schemas = [...source.matchAll(/^const (\w+) = z\b[\s\S]*?;$/gm)];
      for (const [chunk, name] of source.matchAll(/^export async function (\w+)\(formData: FormData\)[\s\S]*?^}/gm)) {
        const code = [chunk, ...schemas.filter(([, schema]) => chunk.includes(schema!)).map(([text]) => text)].join("\n");
        if (/zUuid|isUuid|formData\.get\("(?:\w+Id|id)"\)/.test(code)) withId.push(name!);
      }
    }
    expect(withId.length).toBeGreaterThan(12);
    // planMeal tem teste próprio, com a receita particular de B (ver abaixo).
    expect(withId.filter((name) => !attacked.has(name) && name !== "planMeal")).toEqual([]);
  });

  it("as rotas de API não aceitam os ids da conta B", async () => {
    const before = await everythingOf(B.id);
    actAs(A);
    const post = (body: unknown) => new Request("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json", origin: "http://localhost", host: "localhost" }, body: JSON.stringify(body) });
    const chat = await assistantPost(post({ conversationId: b.conversation, message: "o que eu escrevi antes?" }));
    expect(chat.status).toBe(404);
    const sets = await seriesPost(post({ sessionId: b.session, sets: [{ id: b.set, reps: "99", loadKg: "200", completed: true }] }));
    expect(sets.status).toBe(409);
    // O aviso adiado não leva para a tela guardada no aviso de B.
    expect((await snoozePost(post({ title: "x", body: "y", url: `/notificacoes/abrir/${b.notification}` }))).status).toBe(200);
    const mine = await everythingOf(A.id);
    expect(mine.snoozed_reminders).toEqual([expect.objectContaining({ url: "/hoje" })]);
    expect(JSON.stringify(mine)).not.toMatch(new RegExp(PRIVATE_TEXTS.join("|")));
    expect(await everythingOf(B.id)).toEqual(before);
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

  /**
   * As ações que recebem um id direto são lidas dos próprios arquivos: uma ação nova já nasce
   * conferida. Cada uma é chamada por A com os ids de B (as que recebem formulário estão acima).
   */
  it("varredura: nenhuma ação que recebe um id lê ou altera dados de B", async () => {
    const before = await everythingOf(B.id);
    const everyId = [...new Set(Object.values(before).flatMap((rows) => rows.slice(0, 1).map((r) => r.id)).filter((id): id is string => typeof id === "string"))];
    expect(everyId.length).toBeGreaterThan(20);
    actAs(A);
    const own = await ajustes.createShareLink(form({ label: "Personal da A", days: "7" }));
    const byName: Record<string, string> = {
      sessionId: b.session!,
      planId: b.plan!,
      setId: b.set!,
      itemId: b.planItem!,
      mealId: b.meal!,
      recipeId: b.recipe!,
      ticketId: b.ticket!,
      shareLinkId: b.link!,
      exerciseId: b.libExercise!,
      fromExerciseId: b.libExercise!,
      toExerciseId: b.libExercise2!,
      token: (own as { data: { token: string } }).data.token,
      date: today(),
      slot: "almoco",
      minutes: "30",
      direction: "down",
    };
    /** Um valor para cada parâmetro, pelo nome e pelo tipo escritos na ação. */
    const valueFor = (name: string, type: string, id: string): unknown => {
      if (/^(Array<|\w+\[\])/.test(type)) return [type.startsWith("Array<{") ? valueFor(name, type.slice(6, -1), id) : id];
      if (type.startsWith("{")) return Object.fromEntries([...type.slice(1, -1).matchAll(/(\w+)\??: ((?:Array<\{[^}]*\}>|[^;}])+)/g)].map(([, key, inner]) => [key, key === "id" ? b.set : valueFor(key!, inner!.trim(), id)]));
      if (type.startsWith("FormData")) return form({ id, planId: b.plan, exerciseId: b.libExercise, body: "invadido", message: "invadido", confirmation: "EXCLUIR", email: A.email });
      if (type.startsWith("boolean")) return true;
      if (type.startsWith("number")) return 1;
      const literal = /^"([^"]+)"/.exec(type);
      return byName[name] ?? (literal ? literal[1] : id);
    };
    let calls = 0;
    for (const file of globSync("src/app/**/*actions.ts").filter((f) => !/\/admin\/|\(auth\)/.test(f))) {
      const actions = (await import(path.resolve(file))) as Record<string, (...args: unknown[]) => Promise<unknown>>;
      for (const [, name, signature] of readFileSync(file, "utf8").matchAll(/export async function (\w+)\(([^)]*)\)/g)) {
        const params = [...signature!.matchAll(/(\w+)\??: ((?:Array<\{[^}]*\}>|\{[^}]*\{[^}]*\}[^}]*\}|\{[^}]*\}|[^,])+)/g)].map(([, key, type]) => [key!, type!.trim()] as const);
        // Sem parâmetros, ou só com um formulário: não há id direto para trocar.
        if (!params.some(([, type]) => !type.startsWith("FormData"))) continue;
        const fixed = params.every(([key, type]) => key in byName || !/string/.test(type));
        for (const id of fixed ? [B.id] : everyId) {
          const result = await settle(actions[name!]!(...params.map(([key, type]) => valueFor(key, type, id))));
          calls += 1;
          for (const text of PRIVATE_TEXTS) expect(JSON.stringify(result) ?? "", `${name}(${id})`).not.toContain(text);
        }
      }
    }
    expect(calls).toBeGreaterThan(500);
    expect(await everythingOf(B.id)).toEqual(before);
  });

  it("varredura: nenhuma tela com id abre os dados de B", async () => {
    actAs(A);
    const ids = [...new Set([...Object.values(b), B.id])];
    const pages = globSync("src/app/**/page.tsx").filter((f) => f.includes("[id]") && !f.includes("/admin/"));
    expect(pages.length).toBeGreaterThan(5);
    for (const file of pages) {
      const { default: Page } = (await import(path.resolve(file))) as { default: (props: unknown) => Promise<unknown> };
      for (const id of ids) {
        const opened = await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }).then(
          () => true,
          (error: { digest?: string }) => (/404|NEXT_REDIRECT/.test(String(error.digest)) ? false : Promise.reject(error)),
        );
        expect(opened, `${file} com ${Object.keys(b).find((k) => b[k] === id) ?? "id da conta"}`).toBe(false);
      }
    }
  });

  it("A não consegue usar, favoritar nem copiar a receita particular de B", async () => {
    actAs(A);
    expect(await nutricao.toggleFavorite(b.recipe, true)).toMatchObject(notFound);
    expect(await nutricao.planRecipeQuick(today(), "almoco", b.recipe)).toMatchObject(notFound);
    expect(await nutricao.addMissingToShopping(b.recipe)).toMatchObject(notFound);
    expect(await nutricao.planMeal(form({ date: today(), slot: "jantar", recipeId: b.recipe }))).toMatchObject(notFound);
    const mine = await everythingOf(A.id);
    expect(mine.recipe_favorites).toHaveLength(0);
    expect(mine.meals!.some((m) => m.recipe_id === b.recipe)).toBe(false);
    expect(mine.shopping_items!.some((s) => s.source_recipe_id === b.recipe)).toBe(false);
  });

  it("A não inicia treino com a ficha de B nem usa exercício próprio de B", async () => {
    actAs(A);
    expect(await settle(treino.startSession(b.plan))).toMatchObject(notFound);
    const [aPlan] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, A.id)).limit(1);
    expect(await treino.addPlanItem(form({ planId: aPlan!.id, exerciseId: b.exercise, sets: "3", reps: "10", restSeconds: "60" }))).toEqual({
      ok: false,
      error: "Exercício não encontrado.",
    });
    expect((await everythingOf(A.id)).workout_sessions).toHaveLength(0);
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

  it("o link do profissional só alcança as fichas de quem o criou", async () => {
    actAs(A);
    const created = await ajustes.createShareLink(form({ label: "Personal da A", days: "7" }));
    expect(created.ok).toBe(true);
    const token = (created as { data: { token: string } }).data.token;
    const before = await everythingOf(B.id);

    const attacks = [
      profissional.instructorUpdatePlan(token, form({ id: b.plan, name: "invadido", weekdays: ["1"] })),
      profissional.instructorAddItem(token, form({ planId: b.plan, exerciseId: b.libExercise, sets: "3", reps: "10", restSeconds: "60" })),
      profissional.instructorUpdateItem(token, form({ id: b.planItem, sets: "9", reps: "1", restSeconds: "0" })),
      profissional.instructorRemoveItem(token, b.planItem),
      profissional.instructorMoveItem(token, b.planItem, "down"),
      profissional.instructorReplaceItem(token, form({ id: b.planItem, exerciseId: b.libExercise2 })),
    ];
    for (const attack of attacks) expect(await attack).toMatchObject({ ok: false });
    expect(await everythingOf(B.id)).toEqual(before);

    // Na ficha da própria A, o link funciona e registra quem alterou.
    const [aPlan] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, A.id)).limit(1);
    expect(await profissional.instructorUpdatePlan(token, form({ id: aPlan!.id, name: "Ficha revisada", weekdays: ["2", "4"] }))).toMatchObject({ ok: true });
    const [updated] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.id, aPlan!.id));
    expect(updated).toMatchObject({ name: "Ficha revisada", weekdays: [2, 4], updatedBy: "instrutor", updatedByName: "Personal da A" });

    // O link de B não serve para mexer nas fichas de A, e um link revogado para na hora.
    expect(await profissional.instructorUpdatePlan(bLinkToken, form({ id: aPlan!.id, name: "x", weekdays: ["1"] }))).toMatchObject({ ok: false });
    const [link] = await db.select().from(t.shareLinks).where(eq(t.shareLinks.tokenHash, hashShareToken(token)));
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
    const bBefore = await everythingOf(B.id);
    actAs(C);
    expect(await ajustes.deleteAccount(form({ password: "errada-123", confirmation: "EXCLUIR" }))).toEqual({ ok: false, error: "Senha atual incorreta." });
    expect(await ajustes.deleteAccount(form({ password: C.password, confirmation: "apagar" }))).toMatchObject({ ok: false });
    await expectRedirect(ajustes.deleteAccount(form({ password: C.password, confirmation: "excluir" })), "/entrar?conta=excluida");

    const after = await everythingOf(C.id);
    for (const [table, rows] of Object.entries(after)) expect(rows, table).toHaveLength(0);
    expect(await db.select().from(t.workoutSets).where(eq(t.workoutSets.id, c.set!))).toHaveLength(0);
    expect(await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.id, c.planItem!))).toHaveLength(0);
    expect(await everythingOf(B.id)).toEqual(bBefore);
  });
});
