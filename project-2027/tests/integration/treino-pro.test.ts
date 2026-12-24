import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as ajustes from "@/app/(app)/ajustes/actions";
import * as treino from "@/app/(app)/treino/actions";
import { getPreviousBests, getRecentExerciseSessions } from "@/lib/data/training";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { suggestProgression } from "@/lib/training/progression";
import { parseStoredRecords } from "@/lib/training/records";
import { actAs, createUser, form, redirectTarget, type TestUser } from "./helpers";

let A: TestUser;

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

const exerciseBySlug = async (slug: string) => (await db.select().from(t.exercises).where(eq(t.exercises.slug, slug)))[0]!;

async function firstPlan(userId: string) {
  const [plan] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, userId)).orderBy(asc(t.workoutPlans.sortOrder)).limit(1);
  const items = await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.planId, plan!.id)).orderBy(asc(t.workoutPlanExercises.position));
  return { plan: plan!, items };
}

async function sessionSets(sessionId: string) {
  return db.select().from(t.workoutSets).where(eq(t.workoutSets.sessionId, sessionId)).orderBy(asc(t.workoutSets.position), asc(t.workoutSets.setNumber));
}

beforeAll(async () => {
  A = await createUser();
});

describe("fichas: duplicar e trocar exercícios", () => {
  it("duplica a ficha com todos os exercícios, sem dias fixos e com '(cópia)' no nome", async () => {
    actAs(A);
    const { plan, items } = await firstPlan(A.id);
    const target = await redirectOf(treino.duplicatePlan(plan.id));
    const copyId = target.match(/\/treino\/fichas\/([0-9a-f-]{36})\?copia=1$/)?.[1];
    expect(copyId, target).toBeTruthy();
    const [copy] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.id, copyId!));
    expect(copy).toMatchObject({ userId: A.id, name: `${plan.name} (cópia)`, weekdays: [], focus: plan.focus, color: plan.color, isActive: true });
    const copied = await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.planId, copyId!)).orderBy(asc(t.workoutPlanExercises.position));
    const shape = (rows: typeof items) => rows.map((i) => ({ exerciseId: i.exerciseId, position: i.position, sets: i.sets, reps: i.reps, restSeconds: i.restSeconds, notes: i.notes }));
    expect(shape(copied)).toEqual(shape(items));
    // A original continua igual.
    expect((await firstPlan(A.id)).plan.weekdays).toEqual(plan.weekdays);
  });

  it("troca o exercício de um item: mantém séries, limpa a carga-alvo e ajusta a meta ao mudar para tempo", async () => {
    actAs(A);
    const { items } = await firstPlan(A.id);
    const item = items[0]!;
    await db.update(t.workoutPlanExercises).set({ targetLoadKg: 30 }).where(eq(t.workoutPlanExercises.id, item.id));
    const plank = await exerciseBySlug("prancha-frontal");
    expect(await treino.replacePlanItemExercise(form({ id: item.id, exerciseId: plank.id }))).toMatchObject({ ok: true });
    let [row] = await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.id, item.id));
    expect(row).toMatchObject({ exerciseId: plank.id, sets: item.sets, restSeconds: item.restSeconds, targetLoadKg: null, reps: "30s" });

    const squat = await exerciseBySlug("agachamento-goblet");
    expect(await treino.replacePlanItemExercise(form({ id: item.id, exerciseId: squat.id }))).toMatchObject({ ok: true });
    [row] = await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.id, item.id));
    expect(row).toMatchObject({ exerciseId: squat.id, reps: "10" });

    // Exercício inexistente ou arquivado não entra.
    const [own] = await db.insert(t.exercises).values({ userId: A.id, name: "Arquivado", muscleGroup: "pernas", category: "forca", archivedAt: new Date() }).returning();
    expect(await treino.replacePlanItemExercise(form({ id: item.id, exerciseId: own!.id }))).toMatchObject({ ok: false });
    expect(await treino.replacePlanItemExercise(form({ id: item.id, exerciseId: "00000000-0000-4000-8000-000000000000" }))).toMatchObject({ ok: false });
  });
});

describe("treino ao vivo: sugestão, troca, duração e recordes", () => {
  it("do primeiro treino ao recorde: a sugestão sobe a carga com cuidado e o recorde fica salvo", async () => {
    actAs(A);
    const { plan } = await firstPlan(A.id);
    // Primeiro exercício da ficha com meta em faixa (8-10) e carga, para a sugestão ser previsível.
    const squat = await exerciseBySlug("agachamento-goblet");
    const [item] = await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.planId, plan.id)).orderBy(asc(t.workoutPlanExercises.position)).limit(1);
    await db.update(t.workoutPlanExercises).set({ exerciseId: squat.id, reps: "8-10", sets: 3 }).where(eq(t.workoutPlanExercises.id, item!.id));

    // Treino 1: 3 × 10 com 40 kg (topo da faixa).
    const s1 = (await redirectOf(treino.startSession(plan.id))).split("/").pop()!;
    for (const set of (await sessionSets(s1)).filter((x) => x.exerciseId === squat.id)) {
      expect(await treino.saveSet(set.id, { reps: "10", loadKg: "40" }, true)).toMatchObject({ ok: true });
    }
    expect(await redirectOf(treino.finishSession(form({ sessionId: s1, perceivedEffort: "7" })))).toBe(`/treino/resumo/${s1}`);
    const [done1] = await db.select().from(t.workoutSessions).where(eq(t.workoutSessions.id, s1));
    expect(done1!.status).toBe("concluida");
    expect(done1!.durationSec).toBeGreaterThanOrEqual(60);
    expect(parseStoredRecords(done1!.records)).toEqual([]); // primeira vez não é recorde

    // A sugestão vem do histórico: subir ~2,5% (40 → 41 kg) e voltar para 8 repetições.
    const history = await getRecentExerciseSessions(A.id, [squat.id]);
    expect(history.get(squat.id)).toHaveLength(1);
    const suggestion = suggestProgression({ measure: "reps", target: "8-10", history: history.get(squat.id)!, ageGroup: "adulto" });
    expect(suggestion).toMatchObject({ kind: "subir_carga", loadKg: 41, reps: 8 });

    // Treino 2: a carga sugerida é aplicada às séries pendentes.
    const s2 = (await redirectOf(treino.startSession(plan.id))).split("/").pop()!;
    const squatSets = (await sessionSets(s2)).filter((x) => x.exerciseId === squat.id);
    expect(squatSets.every((x) => x.loadKg === 40)).toBe(true); // começa com a última carga
    expect(await treino.applySuggestedLoad(s2, squat.id, squatSets[0]!.position, 41)).toMatchObject({ ok: true });
    expect((await sessionSets(s2)).filter((x) => x.exerciseId === squat.id).every((x) => x.loadKg === 41)).toBe(true);
    expect(await treino.applySuggestedLoad(s2, squat.id, squatSets[0]!.position, 9999)).toMatchObject({ ok: false });

    for (const set of (await sessionSets(s2)).filter((x) => x.exerciseId === squat.id)) {
      await treino.saveSet(set.id, { reps: "8", loadKg: "41" }, true);
    }

    // Troca durante o treino: a série já feita fica, as restantes vão para o substituto.
    const others = (await sessionSets(s2)).filter((x) => x.exerciseId !== squat.id);
    expect(others.length, "a ficha precisa de outro exercício com 2+ séries").toBeGreaterThanOrEqual(2);
    {
      const from = others[0]!;
      const group = others.filter((x) => x.exerciseId === from.exerciseId && x.position === from.position);
      await treino.saveSet(group[0]!.id, { reps: "10", loadKg: "10" }, true);
      const [fromEx] = await db.select().from(t.exercises).where(eq(t.exercises.id, from.exerciseId));
      const [to] = await db
        .select()
        .from(t.exercises)
        .where(and(eq(t.exercises.muscleGroup, fromEx!.muscleGroup), isNull(t.exercises.userId), ne(t.exercises.id, from.exerciseId)))
        .orderBy(asc(t.exercises.name))
        .limit(1);
      expect(await treino.replaceSessionExercise(s2, from.exerciseId, from.position, to!.id)).toMatchObject({ ok: true });
      const after = (await sessionSets(s2)).filter((x) => x.position === from.position);
      expect(after.filter((x) => x.exerciseId === from.exerciseId).map((x) => x.completed)).toEqual([true]);
      const moved = after.filter((x) => x.exerciseId === to!.id);
      expect(moved.map((x) => x.setNumber)).toEqual(moved.map((_, i) => i + 1));
      expect(moved.every((x) => !x.completed && x.reps === null)).toBe(true);
      expect(moved).toHaveLength(group.length - 1);
      // Nada mais para trocar quando todas as séries já foram feitas.
      expect(await treino.replaceSessionExercise(s2, from.exerciseId, from.position, to!.id)).toMatchObject({ ok: false });
    }

    await redirectOf(treino.finishSession(form({ sessionId: s2, perceivedEffort: "8" })));
    const [done2] = await db.select().from(t.workoutSessions).where(eq(t.workoutSessions.id, s2));
    expect(parseStoredRecords(done2!.records)).toContainEqual({ exerciseId: squat.id, name: squat.name, kind: "carga", value: 41, previous: 40 });

    // Melhores marcas sem contar o próprio treino.
    const bests = await getPreviousBests(A.id, [squat.id], s2);
    expect(bests.get(squat.id)?.maxLoad).toBe(40);

    // Resumo do 2º treino: a "última vez" é o 1º, e não ele mesmo nem o que veio depois.
    const before = await getRecentExerciseSessions(A.id, [squat.id], 1, done2!.startedAt);
    expect(before.get(squat.id)?.map((s) => s.sets.map((x) => x.loadKg))).toEqual([[40, 40, 40]]);
    expect((await getRecentExerciseSessions(A.id, [squat.id], 1, done1!.startedAt)).size).toBe(0);
    expect((await getRecentExerciseSessions(A.id, [squat.id], 3)).get(squat.id)?.map((s) => s.sets[0]!.loadKg)).toEqual([41, 40]);
  });

  it("exercício repetido na ficha: a série extra entra no lugar certo", async () => {
    actAs(A);
    const squat = await exerciseBySlug("agachamento-goblet");
    const plank = await exerciseBySlug("prancha-frontal");
    const [plan] = await db.insert(t.workoutPlans).values({ userId: A.id, name: "Treino com repetição" }).returning();
    await db.insert(t.workoutPlanExercises).values(
      [squat.id, plank.id, squat.id].map((exerciseId, position) => ({ planId: plan!.id, exerciseId, position, sets: position === 0 ? 4 : 2, reps: "10", restSeconds: 60 })),
    );
    const sid = (await redirectOf(treino.startSession(plan!.id))).split("/").pop()!;
    const sizes = async () => {
      const count = [0, 0, 0];
      for (const s of await sessionSets(sid)) count[s.position]!++;
      return count;
    };
    expect(await sizes()).toEqual([4, 2, 2]);
    expect(await treino.addSet(sid, squat.id, 2)).toMatchObject({ ok: true });
    expect(await sizes()).toEqual([4, 2, 3]);
    expect((await sessionSets(sid)).filter((s) => s.position === 2).map((s) => s.setNumber)).toEqual([1, 2, 3]);
    // Posição de outro exercício, fora do treino ou que não é número: nada muda.
    for (const position of [1, 9, -1, 1.5, 1e12, Number.NaN]) expect(await treino.addSet(sid, squat.id, position)).toMatchObject({ ok: false });
    expect(await sizes()).toEqual([4, 2, 3]);
    await redirectOf(treino.discardSession(sid));
  });

  it("não conclui treino sem nenhuma série feita, nem troca exercício em treino já concluído", async () => {
    actAs(A);
    const { plan } = await firstPlan(A.id);
    const sid = (await redirectOf(treino.startSession(plan.id))).split("/").pop()!;
    expect(await treino.finishSession(form({ sessionId: sid, perceivedEffort: "5" }))).toMatchObject({ ok: false });
    const [set] = await sessionSets(sid);
    await treino.saveSet(set!.id, { reps: "5", loadKg: "5" }, true);
    await redirectOf(treino.finishSession(form({ sessionId: sid, perceivedEffort: "5" })));
    const squat = await exerciseBySlug("agachamento-peso-corporal");
    expect(await treino.replaceSessionExercise(sid, set!.exerciseId, set!.position, squat.id)).toMatchObject({ ok: false });
    expect(await treino.applySuggestedLoad(sid, set!.exerciseId, set!.position, 10)).toMatchObject({ ok: false });
  });
});

describe("equipamentos do perfil", () => {
  it("salva só itens válidos, na ordem da lista", async () => {
    actAs(A);
    const result = await ajustes.updateGoals(
      form({ goals: ["saude_geral"], experienceLevel: "iniciante", trainingPlace: "casa", activities: [], limitations: "", equipment: ["banco", "halteres"] }),
    );
    expect(result).toMatchObject({ ok: true });
    const [profile] = await db.select({ equipment: t.profiles.equipment }).from(t.profiles).where(eq(t.profiles.userId, A.id));
    expect(profile!.equipment).toEqual(["halteres", "banco"]);
    expect(await ajustes.updateGoals(form({ goals: ["saude_geral"], experienceLevel: "iniciante", trainingPlace: "casa", equipment: ["foguete"] }))).toMatchObject({ ok: false });
  });
});
