import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getExerciseDays } from "@/lib/data/evolution";
import { getPeriodReport } from "@/lib/data/reports";
import { getDoneSessions, getRecentSessions, getSessionsBetween, getStrengthBests } from "@/lib/data/training";
import { addDays, startOfWeek, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { exercises, profiles, users, workoutSessions, workoutSets } from "@/lib/db/schema";
import { quarterPeriod, weekPeriod, yearPeriod } from "@/lib/reports";
import { estimatedOneRepMax, summarizeSets } from "@/lib/training/progress";
import { createUser, TZ, type TestUser } from "./helpers";

type SetInput = { exerciseId: string; reps?: number | null; loadKg?: number | null; durationSec?: number | null; completed?: boolean };

const today = zonedNow(TZ).date;
const week = startOfWeek(today);
const sleep = { min: 7, max: 9 };
let ana: TestUser;
let bia: TestUser;
let ids: Record<"supino" | "flexao" | "prancha", string>;

async function trained(user: TestUser, date: string, sets: SetInput[], status: "concluida" | "em_andamento" = "concluida", hour = 10) {
  const startedAt = new Date(`${date}T${String(hour).padStart(2, "0")}:00:00-03:00`);
  const [s] = await db
    .insert(workoutSessions)
    .values({ userId: user.id, date, status, planName: "Treino A", startedAt, finishedAt: status === "concluida" ? new Date(startedAt.getTime() + 45 * 60_000) : null })
    .returning({ id: workoutSessions.id });
  if (sets.length) {
    await db.insert(workoutSets).values(sets.map((x, i) => ({ sessionId: s!.id, setNumber: i + 1, reps: null, loadKg: null, durationSec: null, completed: true, ...x })));
  }
  return s!.id;
}

const joined = (user: TestUser, date: string) => db.update(users).set({ createdAt: new Date(`${date}T12:00:00Z`) }).where(eq(users.id, user.id));

async function reportOf(user: TestUser, period: Parameters<typeof getPeriodReport>[2]) {
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
  return getPeriodReport(user.id, profile!, period, sleep);
}

beforeAll(async () => {
  [ana, bia] = [await createUser(), await createUser()];
  const bySlug = async (slug: string) => (await db.select({ id: exercises.id }).from(exercises).where(and(isNull(exercises.userId), eq(exercises.slug, slug))))[0]!.id;
  ids = { supino: await bySlug("supino-reto-barra"), flexao: await bySlug("flexao-bracos"), prancha: await bySlug("prancha-frontal") };
});

describe("evolução dos treinos somada pelo banco", () => {
  it("dá exatamente os mesmos números das contas do app: força estimada, volume, séries e repetições", async () => {
    const user = await createUser();
    // Cargas e repetições de todo tipo (meio quilo, quebradas, uma repetição só, sem carga) e séries não feitas.
    const loads = [0, 0.5, 1, 2.5, 7.3, 12.5, 22.7, 40, 47.5, 61.3, 80, 102.5, 137.9, 200];
    const reps = [1, 2, 3, 5, 6, 8, 10, 12, 15, 17, 20, 30];
    const sets = loads.flatMap((loadKg) => reps.map((n, i) => ({ exerciseId: ids.supino, loadKg, reps: n, completed: i % 5 !== 4 })));
    const byDay = new Map<string, SetInput[]>();
    sets.forEach((s, i) => byDay.set(addDays(week, -(i % 28)), [...(byDay.get(addDays(week, -(i % 28))) ?? []), s]));
    for (const [date, list] of byDay) await trained(user, date, list);

    const rows = await getExerciseDays(user.id, addDays(week, -40), today);
    expect(rows).toHaveLength(byDay.size);
    for (const row of rows) {
      const done = byDay.get(row.date)!.filter((s) => s.completed);
      const e1rm = done.map((s) => estimatedOneRepMax(s.loadKg ?? 0, s.reps ?? 0)).filter((v) => v > 0);
      expect(row, row.date).toMatchObject({
        planned: byDay.get(row.date)!.length,
        sets: done.length,
        reps: done.reduce((a, s) => a + s.reps!, 0),
        bestLoad: Math.max(...done.map((s) => s.loadKg!)) || null,
        bestReps: Math.max(...done.map((s) => s.reps!)),
        e1rm: e1rm.length ? Math.max(...e1rm) : null,
      });
      expect(row.volumeKg).toBeCloseTo(done.reduce((a, s) => a + s.reps! * s.loadKg!, 0), 6);
    }

    // Resumo de cada treino e recordes: iguais aos calculados série a série.
    for (const s of await getSessionsBetween(user.id, addDays(week, -40), today)) {
      expect(s.summary).toEqual(summarizeSets(byDay.get(s.date)!.map((x) => ({ reps: x.reps!, loadKg: x.loadKg!, completed: x.completed!, exerciseId: x.exerciseId }))));
    }
    const [best] = await getStrengthBests(user.id);
    const top = sets.filter((s) => s.completed && s.loadKg > 0).reduce((a, s) => (estimatedOneRepMax(s.loadKg, s.reps) > estimatedOneRepMax(a.loadKg, a.reps) ? s : a));
    expect(best).toMatchObject({ e1rm: estimatedOneRepMax(top.loadKg, top.reps), bestLoad: top.loadKg, reps: top.reps });
  });

  it("só entram treinos concluídos da própria pessoa; exercício sem carga conta repetições, e isometria, tempo", async () => {
    await joined(ana, addDays(week, -120));
    await trained(ana, addDays(week, -14), [{ exerciseId: ids.flexao, reps: 6 }, { exerciseId: ids.flexao, reps: 5 }, { exerciseId: ids.prancha, durationSec: 40 }]);
    await trained(ana, addDays(week, -7), [{ exerciseId: ids.flexao, reps: 8 }, { exerciseId: ids.flexao, reps: 6, completed: false }, { exerciseId: ids.prancha, durationSec: 60 }]);
    await trained(ana, addDays(week, -7), [{ exerciseId: ids.supino, reps: 10, loadKg: 500 }], "em_andamento", 18);
    await trained(bia, addDays(week, -7), [{ exerciseId: ids.supino, reps: 10, loadKg: 300 }]);

    const rows = await getExerciseDays(ana.id, addDays(week, -30), today);
    expect(rows.map((r) => r.exerciseId)).not.toContain(ids.supino);
    expect(rows.filter((r) => r.exerciseId === ids.flexao).map((r) => [r.date, r.sets, r.reps, r.bestReps, r.bestLoad, r.e1rm])).toEqual([
      [addDays(week, -14), 2, 11, 6, null, null],
      [addDays(week, -7), 1, 8, 8, null, null],
    ]);
    expect(rows.filter((r) => r.exerciseId === ids.prancha).map((r) => [r.bestSeconds, r.reps])).toEqual([[40, 0], [60, 0]]);
    expect(await getStrengthBests(ana.id)).toEqual([]);
    expect((await getDoneSessions(ana.id)).map((s) => s.date)).toEqual([addDays(week, -14), addDays(week, -7)]);
    // Treino sem nenhuma série registrada aparece na lista, com tudo zerado.
    const empty = await createUser();
    await trained(empty, week, []);
    expect((await getRecentSessions(empty.id)).map((s) => s.summary)).toEqual([{ completedSets: 0, totalReps: 0, volumeKg: 0, exercises: 0 }]);
  });

  it("3 meses e ano: frequência por semana e por mês, mudança de cada exercício e desempenho médio", async () => {
    const quarter = await reportOf(ana, quarterPeriod(null, today));
    expect(quarter.training).toHaveLength(13);
    expect(quarter.training.reduce((a, b) => a + (b.sessions ?? 0), 0)).toBe(2);
    expect(quarter.repsDone).toBe(19);
    expect(quarter.changesFrom).toBe("comeco-do-periodo");
    expect(Object.fromEntries(quarter.changes.map((c) => [c.exerciseId, [c.kind, c.from, c.to]]))).toEqual({ [ids.flexao]: ["repeticoes", 6, 8], [ids.prancha]: ["tempo", 40, 60] });
    // Média geométrica de 8/6 e 60/40: 141,4.
    expect(quarter.performance.filter((v) => v !== null)).toEqual([100, 141.4]);
    expect(quarter.completion).toBe(83); // 5 de 6 séries previstas

    const year = await reportOf(ana, yearPeriod(null, today));
    expect(year.training.reduce((a, b) => a + (b.sessions ?? 0), 0)).toBe(2);
    expect(year.training.length).toBeGreaterThanOrEqual(6); // começa no mês em que a pessoa entrou no app (no mínimo 6 meses)
    expect(year.training.length).toBeLessThanOrEqual(7);
    expect(year.comparable).toBe(false);
  });

  it("semana: cada dia com o previsto e o feito; conta nova não vê falta nem comparação de antes de entrar", async () => {
    const nova = await createUser();
    await db.update(profiles).set({ gymDays: [0, 1, 2, 3, 4, 5, 6] }).where(eq(profiles.userId, nova.id));
    await trained(nova, today, [{ exerciseId: ids.supino, reps: 10, loadKg: 20 }]);
    const r = await reportOf(nova, weekPeriod(today, today));
    expect(r.since).toBe(today);
    expect(r.comparable).toBe(false);
    expect(r.daysUsed).toBe(1);
    expect(r.days.find((d) => d.date === today)).toMatchObject({ planned: true, done: true });
    expect(r.days.filter((d) => d.date < today).every((d) => !d.planned && !d.done)).toBe(true);
    // Ninguém é cobrado por dias em que ainda não usava o app.
    expect(r.current.sessionsDue).toBe(1);
    expect(r.suggestions.some((s) => s.href === "/treino/fichas")).toBe(false);
    // Um treino antigo, registrado depois do cadastro, passa a valer como começo.
    await trained(nova, addDays(week, -21), [{ exerciseId: ids.supino, reps: 10, loadKg: 15 }]);
    expect((await reportOf(nova, weekPeriod(today, today))).since).toBe(addDays(week, -21));
  });
});
