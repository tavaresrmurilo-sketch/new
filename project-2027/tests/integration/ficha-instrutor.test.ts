import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import * as ajustes from "@/app/(app)/ajustes/actions";
import * as treino from "@/app/(app)/treino/actions";
import { GET as openPlan } from "@/app/(app)/treino/abrir/[id]/route";
import { saveImportedSheets } from "@/app/(app)/treino/importar/actions";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { parseWorkoutText } from "@/lib/training/sheet-parser";
import { actAs, createUser, form, redirectTarget, type TestUser } from "./helpers";
import { request } from "./request";

let A: TestUser;
let B: TestUser;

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
const itemsOf = (planId: string) =>
  db
    .select({ item: t.workoutPlanExercises, name: t.exercises.name, userId: t.exercises.userId, basedOnId: t.exercises.basedOnId, slug: t.exercises.slug })
    .from(t.workoutPlanExercises)
    .innerJoin(t.exercises, eq(t.exercises.id, t.workoutPlanExercises.exerciseId))
    .where(eq(t.workoutPlanExercises.planId, planId))
    .orderBy(asc(t.workoutPlanExercises.position));

async function newPlan(user: TestUser, name: string, weekdays: string[] = [], reminderTime = ""): Promise<string> {
  actAs(user);
  const target = await redirectOf(treino.createPlan(form({ name, weekdays, reminderTime, color: "blue" })));
  return target.split("/").pop()!;
}

beforeAll(async () => {
  // Contas sem treino pronto: a ficha é a que a pessoa cadastra.
  A = await createUser({ onboarding: { importTemplates: undefined } });
  B = await createUser({ onboarding: { importTemplates: undefined } });
});

describe("ficha do instrutor: cadastro", () => {
  it("o cadastro inicial não cria fichas sozinho (treino pronto é opcional)", async () => {
    expect(await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, A.id))).toHaveLength(0);
  });

  it("Treino A com dias e horário próprios; dias de academia do perfil seguem as fichas", async () => {
    const planId = await newPlan(A, "Treino A — Peito e tríceps", ["1", "4"], "06:30");
    const [plan] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.id, planId));
    expect(plan).toMatchObject({ name: "Treino A — Peito e tríceps", weekdays: [1, 4], reminderTime: "06:30" });
    const [profile] = await db.select({ gymDays: t.profiles.gymDays }).from(t.profiles).where(eq(t.profiles.userId, A.id));
    expect(profile!.gymDays).toEqual([1, 4]);
    await newPlan(A, "Treino B — Costas", ["2", "5"]);
    const [after] = await db.select({ gymDays: t.profiles.gymDays }).from(t.profiles).where(eq(t.profiles.userId, A.id));
    expect(after!.gymDays).toEqual([1, 2, 4, 5]);
  });

  it("exercício com o nome exato da ficha, séries com repetições e cargas próprias, observações e demonstração", async () => {
    const planId = await newPlan(A, "Treino C");
    actAs(A);
    // Nome igual ao da biblioteca: usa o da biblioteca.
    expect(await treino.addPlanItem(form({ planId, exerciseName: "Supino reto com barra", setScheme: scheme(["12", 20], ["10", 22.5], ["8", 25]), restSeconds: "90", notes: "Descer em 3 s" }))).toMatchObject({ ok: true });
    // Nome da academia, parecido com o da biblioteca: exercício próprio com o nome exato, ligado ao da biblioteca.
    expect(await treino.addPlanItem(form({ planId, exerciseName: "Puxada frente aberta", setScheme: scheme(["10", 50], ["10", 50], ["10", 50], ["10", 50]), restSeconds: "60" }))).toMatchObject({ ok: true });
    // Nome sem correspondência: exercício próprio, sem demonstração.
    expect(await treino.addPlanItem(form({ planId, exerciseName: "Remada cavalinho", setScheme: scheme(["8-10", 40], ["8-10", 40]), restSeconds: "60" }))).toMatchObject({ ok: true });
    // Mesmo nome de novo: reaproveita o exercício (o histórico fica junto).
    expect(await treino.addPlanItem(form({ planId, exerciseName: "remada  cavalinho", setScheme: scheme(["12", 30]), restSeconds: "45" }))).toMatchObject({ ok: true });

    const items = await itemsOf(planId);
    expect(items.map((i) => i.name)).toEqual(["Supino reto com barra", "Puxada frente aberta", "Remada cavalinho", "Remada cavalinho"]);
    expect(items[0]!.userId).toBeNull(); // da biblioteca
    expect(items[0]!.item).toMatchObject({ sets: 3, reps: "12/10/8", targetLoadKg: 20, restSeconds: 90, notes: "Descer em 3 s" });
    expect(items[0]!.item.setScheme).toEqual([
      { reps: "12", loadKg: 20 },
      { reps: "10", loadKg: 22.5 },
      { reps: "8", loadKg: 25 },
    ]);
    expect(items[1]!.userId).toBe(A.id);
    const [base] = await db.select({ name: t.exercises.name }).from(t.exercises).where(eq(t.exercises.id, items[1]!.basedOnId!));
    expect(base!.name).toBe("Puxada frontal");
    expect(items[2]!.basedOnId).toBeNull();
    expect(items[3]!.item.exerciseId).toBe(items[2]!.item.exerciseId);
    // O exercício próprio é só da pessoa.
    actAs(B);
    expect(await treino.addPlanItem(form({ planId, exerciseName: "X", setScheme: scheme(["10", null]), restSeconds: "60" }))).toMatchObject({ ok: false });
  });

  it("editar (renomear e mudar séries), duplicar e reorganizar", async () => {
    const planId = await newPlan(A, "Treino D");
    actAs(A);
    await treino.addPlanItem(form({ planId, exerciseName: "Leg press 45°", setScheme: scheme(["12", 100], ["10", 120]), restSeconds: "90" }));
    await treino.addPlanItem(form({ planId, exerciseName: "Cadeira extensora", setScheme: scheme(["15", 35]), restSeconds: "60" }));
    let items = await itemsOf(planId);
    expect(await treino.updatePlanItem(form({ id: items[0]!.item.id, exerciseName: "Leg press 45° unilateral", setScheme: scheme(["12", 50], ["12", 50], ["10", 55]), restSeconds: "75", notes: "Uma perna por vez" }))).toMatchObject({ ok: true });
    expect(await treino.duplicatePlanItem(items[0]!.item.id)).toMatchObject({ ok: true });
    items = await itemsOf(planId);
    expect(items.map((i) => i.name)).toEqual(["Leg press 45° unilateral", "Leg press 45° unilateral", "Cadeira extensora"]);
    expect(items[1]!.item).toMatchObject({ sets: 3, notes: "Uma perna por vez", restSeconds: 75 });
    expect(items.map((i) => i.item.position)).toEqual([0, 1, 2]);
    expect(await treino.movePlanItem(items[2]!.item.id, "up")).toMatchObject({ ok: true });
    expect((await itemsOf(planId)).map((i) => i.name)).toEqual(["Leg press 45° unilateral", "Cadeira extensora", "Leg press 45° unilateral"]);
  });
});

describe("ficha do instrutor: treino", () => {
  it("cada série começa com a carga e as repetições da ficha; mudar a carga no treino não muda a ficha", async () => {
    const planId = await newPlan(A, "Treino E");
    actAs(A);
    await treino.addPlanItem(form({ planId, exerciseName: "Supino reto com barra", setScheme: scheme(["12", 20], ["10", 22.5], ["8", 25]), restSeconds: "90" }));
    const sessionPath = await redirectOf(treino.startSession(planId));
    const sessionId = sessionPath.split("/").pop()!;
    const sets = await db.select().from(t.workoutSets).where(eq(t.workoutSets.sessionId, sessionId)).orderBy(asc(t.workoutSets.setNumber));
    expect(sets.map((s) => [s.targetReps, s.targetLoadKg, s.loadKg])).toEqual([
      ["12", 20, 20],
      ["10", 22.5, 22.5],
      ["8", 25, 25],
    ]);
    // Hoje fez mais pesado na 2ª e 3ª séries.
    await treino.saveSet(sets[0]!.id, { reps: "12", loadKg: "20" }, true);
    await treino.saveSet(sets[1]!.id, { reps: "10", loadKg: "25" }, true);
    await treino.saveSet(sets[2]!.id, { reps: "8", loadKg: "27,5" }, true);
    // Concluir sem pedir: a ficha continua igual.
    await redirectOf(treino.finishSession(form({ sessionId, perceivedEffort: "7" })));
    let [item] = (await itemsOf(planId)).map((i) => i.item);
    expect(item!.setScheme!.map((s) => s.loadKg)).toEqual([20, 22.5, 25]);

    // Outro treino: agora pedindo para atualizar a ficha.
    const second = (await redirectOf(treino.startSession(planId))).split("/").pop()!;
    const sets2 = await db.select().from(t.workoutSets).where(eq(t.workoutSets.sessionId, second)).orderBy(asc(t.workoutSets.setNumber));
    await treino.saveSet(sets2[0]!.id, { reps: "12", loadKg: "22,5" }, true);
    await treino.saveSet(sets2[1]!.id, { reps: "10", loadKg: "25" }, true);
    await treino.saveSet(sets2[2]!.id, { reps: "8", loadKg: "27,5" }, true);
    await redirectOf(treino.finishSession(form({ sessionId: second, perceivedEffort: "8", atualizarFicha: [sets2[0]!.exerciseId] })));
    [item] = (await itemsOf(planId)).map((i) => i.item);
    expect(item!.setScheme!.map((s) => s.loadKg)).toEqual([22.5, 25, 27.5]);
    expect(item!.setScheme!.map((s) => s.reps)).toEqual(["12", "10", "8"]); // repetições da ficha mantidas
    expect(item!.targetLoadKg).toBe(22.5);
  });

  it("o lembrete abre direto o treino da ficha (ou o treino dela em andamento)", async () => {
    const planId = await newPlan(A, "Treino F");
    actAs(A);
    await treino.addPlanItem(form({ planId, exerciseName: "Prancha", setScheme: scheme(["30s", null]), restSeconds: "30" }));
    const open = (cookie: string) => openPlan(new NextRequest(`http://localhost/treino/abrir/${planId}`, { headers: { cookie } }), { params: Promise.resolve({ id: planId }) });
    const cookie = `${SESSION_COOKIE}=${request.cookies.get(SESSION_COOKIE)}`;
    let res = await open(cookie);
    expect(res.headers.get("location")).toBe(`http://localhost/treino/fichas/${planId}?lembrete=1`);
    const sessionId = (await redirectOf(treino.startSession(planId))).split("/").pop()!;
    res = await open(cookie);
    expect(res.headers.get("location")).toBe(`http://localhost/treino/sessao/${sessionId}`);
    await treino.discardSession(sessionId).catch(() => {});
    // Ficha de outra pessoa: não abre.
    actAs(B);
    res = await openPlan(new NextRequest(`http://localhost/treino/abrir/${planId}`), { params: Promise.resolve({ id: planId }) });
    expect(res.headers.get("location")).toBe("http://localhost/treino");
  });
});

describe("exclusão da conta", () => {
  it("apaga também os exercícios próprios (nome da ficha) já usados no histórico de treinos", async () => {
    const C = await createUser({ onboarding: { importTemplates: undefined } });
    const planId = await newPlan(C, "Treino G");
    actAs(C);
    await treino.addPlanItem(form({ planId, exerciseName: "Remada cavalinho pegada neutra", setScheme: scheme(["10", 40]), restSeconds: "60" }));
    const sessionId = (await redirectOf(treino.startSession(planId))).split("/").pop()!;
    const [set] = await db.select().from(t.workoutSets).where(eq(t.workoutSets.sessionId, sessionId));
    await treino.saveSet(set!.id, { reps: "10", loadKg: "40" }, true);
    await redirectOf(treino.finishSession(form({ sessionId, perceivedEffort: "6" })));
    expect(await redirectOf(ajustes.deleteAccount(form({ confirmation: "EXCLUIR", password: C.password })))).toBe("/entrar?conta=excluida");
    expect(await db.select().from(t.users).where(eq(t.users.id, C.id))).toHaveLength(0);
    expect(await db.select().from(t.exercises).where(eq(t.exercises.userId, C.id))).toHaveLength(0);
    expect(await db.select().from(t.workoutSessions).where(eq(t.workoutSessions.userId, C.id))).toHaveLength(0);
  });
});

describe("importação de fichas", () => {
  it("texto lido, revisado e salvo exatamente como conferido (sem gerar nada)", async () => {
    const { sheets } = parseWorkoutText(`TREINO A - Pernas (seg e sex)
Agachamento livre 4x10 60kg desc 2min
Cadeira flexora 3x12/10/8 30/35/40kg
TREINO B - Superiores
Desenvolvimento militar 4x8 30kg obs: barra livre`);
    actAs(B);
    const payload = {
      sheets: sheets.map((s) => ({
        name: s.name,
        focus: s.focus,
        weekdays: s.weekdays,
        reminderTime: s.name === "Treino A" ? "18:30" : "",
        exercises: s.exercises.map((e) => ({ name: e.name, scheme: e.scheme, restSeconds: e.restSeconds, notes: e.notes })),
      })),
    };
    const target = await redirectOf(saveImportedSheets(payload));
    expect(target).toBe("/treino/fichas?importadas=2");
    const plans = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, B.id)).orderBy(asc(t.workoutPlans.sortOrder));
    expect(plans.map((p) => [p.name, p.focus, p.weekdays, p.reminderTime])).toEqual([
      ["Treino A", "Pernas", [1, 5], "18:30"],
      ["Treino B", "Superiores", [], null],
    ]);
    const a = await itemsOf(plans[0]!.id);
    expect(a.map((i) => i.name)).toEqual(["Agachamento livre", "Cadeira flexora"]);
    expect(a[0]!.item).toMatchObject({ sets: 4, reps: "10", targetLoadKg: 60, restSeconds: 120 });
    expect(a[1]!.item.setScheme).toEqual([
      { reps: "12", loadKg: 30 },
      { reps: "10", loadKg: 35 },
      { reps: "8", loadKg: 40 },
    ]);
    const b = await itemsOf(plans[1]!.id);
    expect(b[0]).toMatchObject({ name: "Desenvolvimento militar" });
    expect(b[0]!.item).toMatchObject({ notes: "barra livre", restSeconds: 60 });
    // Os exercícios novos ficam só na conta de quem importou.
    const own = await db.select({ name: t.exercises.name }).from(t.exercises).where(and(eq(t.exercises.userId, B.id), isNull(t.exercises.archivedAt)));
    expect(own.map((e) => e.name).sort()).toEqual(expect.arrayContaining(["Agachamento livre", "Desenvolvimento militar"]));
    // Dias de academia do perfil seguem as fichas.
    const [profile] = await db.select({ gymDays: t.profiles.gymDays }).from(t.profiles).where(eq(t.profiles.userId, B.id));
    expect(profile!.gymDays).toEqual([1, 5]);
  });

  it("revisão incompleta não salva nada", async () => {
    actAs(B);
    const before = (await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, B.id))).length;
    expect(await saveImportedSheets({ sheets: [{ name: "Treino Z", exercises: [] }] })).toMatchObject({ ok: false });
    expect(await saveImportedSheets({ sheets: [{ name: "", exercises: [{ name: "Supino", scheme: [{ reps: "10", loadKg: null }], restSeconds: 60 }] }] })).toMatchObject({ ok: false });
    expect((await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, B.id))).length).toBe(before);
  });

  it("exercício sem repetições não some em silêncio: a pessoa é avisada de qual é, e nada é salvo", async () => {
    actAs(B);
    const before = (await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, B.id))).length;
    const good = { name: "Supino reto", scheme: [{ reps: "10", loadKg: 30 }], restSeconds: 60 };
    const bad = { name: "Crucifixo máquina", scheme: [{ reps: " ", loadKg: 20 }], restSeconds: 60 };
    expect(await saveImportedSheets({ sheets: [{ name: "Treino Z", exercises: [good, bad] }] })).toEqual({ ok: false, error: "Confira as repetições de “Crucifixo máquina” (ex.: 10, 8-12 ou 30s)." });
    expect((await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, B.id))).length).toBe(before);
  });

  it("se algo falha no meio do salvamento, nenhuma ficha fica pela metade", async () => {
    actAs(B);
    const count = async () => [
      (await db.select({ id: t.workoutPlans.id }).from(t.workoutPlans).where(eq(t.workoutPlans.userId, B.id))).length,
      (await db.select({ id: t.exercises.id }).from(t.exercises).where(eq(t.exercises.userId, B.id))).length,
    ];
    const before = await count();
    const exercise = (name: string, restSeconds = 60) => ({ name, scheme: [{ reps: "10", loadKg: 30 }], restSeconds });
    const sheets = [
      { name: "Treino Y", exercises: [exercise("Exercício só desta ficha")] },
      { name: "Treino Z", exercises: [exercise("Outro exercício só daqui", 599)] },
    ];
    // O banco passa a recusar um item da segunda ficha, depois de as fichas e os exercícios já terem sido gravados.
    await db.execute(sql`create function falha_de_teste() returns trigger language plpgsql as $$ begin if new.rest_seconds = 599 then raise exception 'falha de teste'; end if; return new; end $$`);
    await db.execute(sql`create trigger falha_de_teste before insert on workout_plan_exercises for each row execute function falha_de_teste()`);
    try {
      await expect(saveImportedSheets({ sheets })).rejects.toThrow(/Failed query/);
      expect(await count()).toEqual(before);
    } finally {
      await db.execute(sql`drop function falha_de_teste() cascade`);
    }
    expect(await redirectOf(saveImportedSheets({ sheets }))).toBe("/treino/fichas?importadas=2");
    expect(await count()).toEqual([before[0]! + 2, before[1]! + 2]);
  });
});
