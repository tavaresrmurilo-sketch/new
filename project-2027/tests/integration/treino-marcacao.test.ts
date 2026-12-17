import { and, asc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as treino from "@/app/(app)/treino/actions";
import { POST as saveOnClose } from "@/app/api/treino/series/route";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { actAs, createUser, form, redirectTarget, signOut, type TestUser } from "./helpers";

/**
 * Marcação direta na ficha (correção de "não consigo marcar o exercício como feito"): metas comuns
 * em fichas de instrutor ("8-12", "20-30s", "20 min", "falha") marcam sem digitar nada, o exercício
 * inteiro marca e desmarca, o salvamento automático grava em lote (inclusive pela rota usada ao
 * fechar o app) e a ficha do instrutor nunca muda.
 */

let A: TestUser;
let B: TestUser;
let planId: string;
let sessionId: string;

async function redirectOf(run: Promise<unknown>): Promise<string> {
  try {
    const result = await run;
    throw new Error(`Esperava redirecionamento, veio ${JSON.stringify(result)}`);
  } catch (error) {
    const target = redirectTarget(error);
    if (target === null) throw error;
    return target;
  }
}

const scheme = (...sets: Array<[string, number | null]>) => JSON.stringify(sets.map(([reps, loadKg]) => ({ reps, loadKg })));
const planItems = (id: string) => db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.planId, id)).orderBy(asc(t.workoutPlanExercises.position));
const openSessions = (userId: string) => db.select().from(t.workoutSessions).where(and(eq(t.workoutSessions.userId, userId), eq(t.workoutSessions.status, "em_andamento")));
const setsAt = async (id: string, position: number) =>
  db
    .select()
    .from(t.workoutSets)
    .where(and(eq(t.workoutSets.sessionId, id), eq(t.workoutSets.position, position)))
    .orderBy(asc(t.workoutSets.setNumber));

async function newPlan(name: string): Promise<string> {
  const target = await redirectOf(treino.createPlan(form({ name, weekdays: [], reminderTime: "", color: "blue" })));
  return target.split("/").pop()!;
}

function postOnClose(body: unknown, headers: Record<string, string> = {}) {
  return saveOnClose(
    new Request("https://app.test/api/treino/series", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://app.test", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeAll(async () => {
  // Contas sem treino pronto: a ficha é a do instrutor, cadastrada pela pessoa.
  A = await createUser({ onboarding: { importTemplates: undefined } });
  B = await createUser({ onboarding: { importTemplates: undefined } });
  actAs(A);
  planId = await newPlan("Ficha do instrutor");
  await treino.addPlanItem(form({ planId, exerciseName: "Supino reto com barra", setScheme: scheme(["8-12", 20], ["8-12", 20], ["8-12", 20]), restSeconds: "90" }));
  await treino.addPlanItem(form({ planId, exerciseName: "Prancha", setScheme: scheme(["20-30s", null], ["20-30s", null]), restSeconds: "45" }));
  await treino.addPlanItem(form({ planId, exerciseName: "Esteira", setScheme: scheme(["20 min", null]), restSeconds: "30" }));
  await treino.addPlanItem(form({ planId, exerciseName: "Abdominal na máquina", setScheme: scheme(["falha", 30], ["falha", 30]), restSeconds: "60" }));
  expect(await planItems(planId)).toHaveLength(4);
});

describe("treino: marcar direto na ficha", () => {
  it("marcar o exercício inteiro na ficha do dia abre o treino da ficha e completa com a ficha o que ficou em branco", async () => {
    actAs(A);
    const before = await planItems(planId);
    expect(await openSessions(A.id)).toHaveLength(0);

    const result = await treino.setExerciseDone({ planId, position: 0, done: true });
    expect(result).toMatchObject({ ok: true });
    sessionId = (result as { data: { sessionId: string } }).data.sessionId;
    const open = await openSessions(A.id);
    expect(open.map((s) => [s.id, s.planId])).toEqual([[sessionId, planId]]);

    // Faixa "8-12": marca com o menor número; a carga planejada vem da ficha.
    const supino = await setsAt(sessionId, 0);
    expect(supino.map((s) => [s.completed, s.reps, s.loadKg, s.targetReps, s.targetLoadKg])).toEqual([
      [true, 8, 20, "8-12", 20],
      [true, 8, 20, "8-12", 20],
      [true, 8, 20, "8-12", 20],
    ]);
    expect(supino.every((s) => s.completedAt !== null)).toBe(true);
    // Os outros exercícios continuam por fazer, e a ficha do instrutor não muda.
    for (const position of [1, 2, 3]) expect((await setsAt(sessionId, position)).every((s) => !s.completed)).toBe(true);
    expect(await planItems(planId)).toEqual(before);
  });

  it("metas de tempo e 'falha' também marcam: 20-30s → 20 s, 20 min → 1200 s, 'falha' sem inventar repetições", async () => {
    actAs(A);
    // Pela ficha de novo (sem o id do treino): usa o treino já aberto, não abre outro.
    expect(await treino.setExerciseDone({ planId, position: 1, done: true })).toMatchObject({ ok: true, data: { sessionId } });
    expect(await treino.setExerciseDone({ sessionId, position: 2, done: true })).toMatchObject({ ok: true });
    expect(await treino.setExerciseDone({ sessionId, position: 3, done: true })).toMatchObject({ ok: true });
    expect(await openSessions(A.id)).toHaveLength(1);

    expect((await setsAt(sessionId, 1)).map((s) => [s.completed, s.durationSec, s.reps])).toEqual([
      [true, 20, null],
      [true, 20, null],
    ]);
    expect((await setsAt(sessionId, 2)).map((s) => [s.completed, s.durationSec])).toEqual([[true, 1200]]);
    expect((await setsAt(sessionId, 3)).map((s) => [s.completed, s.reps, s.loadKg])).toEqual([
      [true, null, 30],
      [true, null, 30],
    ]);
  });

  it("desfazer a conclusão mantém o que foi registrado; marcar de novo não apaga o que a pessoa digitou", async () => {
    actAs(A);
    expect(await treino.setExerciseDone({ sessionId, position: 0, done: false })).toMatchObject({ ok: true });
    let supino = await setsAt(sessionId, 0);
    expect(supino.map((s) => [s.completed, s.completedAt, s.reps, s.loadKg])).toEqual([
      [false, null, 8, 20],
      [false, null, 8, 20],
      [false, null, 8, 20],
    ]);

    // Série 1 com o que foi feito de verdade; o exercício inteiro marcado depois mantém esses valores.
    expect(await treino.saveSets(sessionId, [{ id: supino[0]!.id, reps: "12", loadKg: "22,5", completed: false }])).toMatchObject({ ok: true });
    expect(await treino.setExerciseDone({ sessionId, position: 0, done: true })).toMatchObject({ ok: true });
    supino = await setsAt(sessionId, 0);
    expect(supino.map((s) => [s.completed, s.reps, s.loadKg])).toEqual([
      [true, 12, 22.5],
      [true, 8, 20],
      [true, 8, 20],
    ]);
  });

  it("com o treino de outra ficha aberto, marcar em outra ficha avisa e não mexe em nada", async () => {
    actAs(A);
    const other = await newPlan("Outra ficha");
    await treino.addPlanItem(form({ planId: other, exerciseName: "Remada baixa na polia", setScheme: scheme(["10", 40]), restSeconds: "60" }));
    const result = await treino.setExerciseDone({ planId: other, position: 0, done: true });
    expect(result).toMatchObject({ ok: false });
    expect((result as { error: string }).error).toMatch(/Há outro treino em andamento/);
    expect((await openSessions(A.id)).map((s) => s.id)).toEqual([sessionId]);
    // Outra pessoa não marca no treino de A.
    actAs(B);
    expect(await treino.setExerciseDone({ sessionId, position: 0, done: false })).toMatchObject({ ok: false });
    expect((await setsAt(sessionId, 0)).every((s) => s.completed)).toBe(true);
  });
});

describe("treino: salvamento automático", () => {
  it("grava várias séries de uma vez; recusa valor fora do limite; séries de outra pessoa ficam intactas", async () => {
    actAs(A);
    const [s1, s2] = await setsAt(sessionId, 0);
    expect(
      await treino.saveSets(sessionId, [
        { id: s1!.id, reps: "10", loadKg: "25", completed: true },
        { id: s2!.id, reps: "9", loadKg: "", completed: false },
      ]),
    ).toMatchObject({ ok: true });
    let sets = await setsAt(sessionId, 0);
    expect(sets.slice(0, 2).map((s) => [s.completed, s.reps, s.loadKg])).toEqual([
      [true, 10, 25],
      [false, 9, null],
    ]);

    expect(await treino.saveSets(sessionId, [{ id: s1!.id, reps: "900", completed: true }])).toMatchObject({ ok: false });

    // B não grava no treino de A, nem usando um treino próprio com as séries de A.
    actAs(B);
    expect(await treino.saveSets(sessionId, [{ id: s1!.id, reps: "1", completed: false }])).toMatchObject({ ok: false });
    const own = (await redirectOf(treino.startSession(null))).split("/").pop()!;
    expect(await treino.saveSets(own, [{ id: s1!.id, reps: "1", completed: false }])).toMatchObject({ ok: true });
    sets = await setsAt(sessionId, 0);
    expect([sets[0]!.completed, sets[0]!.reps]).toEqual([true, 10]);
    expect(await treino.discardSession(own).catch((error: unknown) => redirectTarget(error))).toBe("/treino");
  });

  it("rota usada ao fechar o app: grava com a sessão da pessoa; recusa sem login, de outro site, dados inválidos e treino concluído", async () => {
    actAs(A);
    const [, , s3] = await setsAt(sessionId, 0);
    const res = await postOnClose({ sessionId, sets: [{ id: s3!.id, reps: "7", loadKg: "20", durationSec: null, completed: true }] });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, saved: 1 });
    expect((await setsAt(sessionId, 0))[2]).toMatchObject({ reps: 7, loadKg: 20, completed: true });

    expect((await postOnClose({ sessionId, sets: [] }, { origin: "https://outro-site.test" })).status).toBe(403);
    expect((await postOnClose("{ não é json")).status).toBe(400);
    expect((await postOnClose({ sessionId, sets: [{ id: "x", completed: true }] })).status).toBe(400);
    signOut();
    expect((await postOnClose({ sessionId, sets: [] })).status).toBe(401);

    // Treino concluído: nada mais é gravado nele.
    actAs(A);
    expect(await redirectOf(treino.finishSession(form({ sessionId, perceivedEffort: "7" })))).toBe(`/treino/resumo/${sessionId}`);
    const closed = await postOnClose({ sessionId, sets: [{ id: s3!.id, reps: "1", completed: false }] });
    expect(closed.status).toBe(409);
    expect(await closed.json()).toMatchObject({ error: "Este treino já foi concluído." });
    expect((await setsAt(sessionId, 0))[2]).toMatchObject({ reps: 7, completed: true });
    expect(await openSessions(A.id)).toHaveLength(0);
  });
});
