import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as treino from "@/app/(app)/treino/actions";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { actAs, createUser, form, redirectTarget, type TestUser } from "./helpers";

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

const openSessions = (userId: string) => db.select().from(t.workoutSessions).where(and(eq(t.workoutSessions.userId, userId), eq(t.workoutSessions.status, "em_andamento")));
const sessionById = async (id: string) => (await db.select().from(t.workoutSessions).where(eq(t.workoutSessions.id, id)))[0]!;
const firstSet = async (sessionId: string) => (await db.select().from(t.workoutSets).where(eq(t.workoutSets.sessionId, sessionId)).limit(1))[0]!;
const firstPlanId = async (userId: string) => (await db.select({ id: t.workoutPlans.id }).from(t.workoutPlans).where(eq(t.workoutPlans.userId, userId)).limit(1))[0]!.id;

beforeAll(async () => {
  A = await createUser();
  B = await createUser();
});

describe("treino ao vivo: sessões, pausas e duração", () => {
  it("dois toques em 'Iniciar' ao mesmo tempo criam um único treino", async () => {
    actAs(A);
    const planId = await firstPlanId(A.id);
    // A abertura livre pode vencer a corrida e criar uma sessão sem séries. Os testes
    // seguintes precisam da ficha: primeiro disputamos duas aberturas da mesma ficha.
    const targets = await Promise.all([redirectOf(treino.startSession(planId)), redirectOf(treino.startSession(planId))]);
    // Um toque em treino livre enquanto existe uma sessão deve reaproveitá-la.
    targets.push(await redirectOf(treino.startSession(null)));
    const open = await openSessions(A.id);
    expect(open).toHaveLength(1);
    expect(new Set(targets)).toEqual(new Set([`/treino/sessao/${open[0]!.id}`]));
    expect(open[0]!.lastActivityAt).not.toBeNull();
  });

  it("pausar congela o tempo; retomar desconta a pausa; marcar série com o treino pausado retoma", async () => {
    actAs(A);
    const [session] = await openSessions(A.id);
    expect(await treino.pauseSession(session!.id)).toMatchObject({ ok: true });
    // Simula 10 minutos de pausa.
    await db.update(t.workoutSessions).set({ pausedAt: new Date(Date.now() - 10 * 60_000) }).where(eq(t.workoutSessions.id, session!.id));
    expect(await treino.resumeSession(session!.id)).toMatchObject({ ok: true });
    let after = await sessionById(session!.id);
    expect(after.pausedAt).toBeNull();
    expect(after.pausedSec).toBeGreaterThanOrEqual(599);
    expect(after.pausedSec).toBeLessThan(620);

    await treino.pauseSession(session!.id);
    await db.update(t.workoutSessions).set({ pausedAt: new Date(Date.now() - 5 * 60_000) }).where(eq(t.workoutSessions.id, session!.id));
    const set = await firstSet(session!.id);
    expect(await treino.saveSet(set.id, { reps: "10", loadKg: "20" }, true)).toMatchObject({ ok: true });
    after = await sessionById(session!.id);
    expect(after.pausedAt).toBeNull();
    expect(after.pausedSec).toBeGreaterThanOrEqual(599 + 299);
  });

  it("outra conta não pausa, não retoma nem finaliza o treino de A", async () => {
    actAs(A);
    const [session] = await openSessions(A.id);
    actAs(B);
    expect(await treino.pauseSession(session!.id)).toMatchObject({ ok: false });
    expect(await treino.resumeSession(session!.id)).toMatchObject({ ok: false });
    expect(await treino.continueForgottenSession(session!.id)).toMatchObject({ ok: false });
    expect(await treino.finishSession(form({ sessionId: session!.id, perceivedEffort: "7" }))).toMatchObject({ ok: false });
    expect((await sessionById(session!.id)).status).toBe("em_andamento");
  });

  it("treino esquecido: continuar transforma o tempo parado em pausa", async () => {
    actAs(A);
    const [session] = await openSessions(A.id);
    // Começou ontem; última atividade 40 min depois do início.
    const started = new Date(Date.now() - 20 * 3600_000);
    await db
      .update(t.workoutSessions)
      .set({ startedAt: started, lastActivityAt: new Date(started.getTime() + 40 * 60_000), pausedSec: 0, pausedAt: null })
      .where(eq(t.workoutSessions.id, session!.id));
    expect(await treino.continueForgottenSession(session!.id)).toMatchObject({ ok: true });
    const after = await sessionById(session!.id);
    const elapsed = Math.floor((Date.now() - after.startedAt.getTime()) / 1000) - after.pausedSec;
    expect(elapsed).toBeGreaterThanOrEqual(40 * 60 - 5);
    expect(elapsed).toBeLessThan(40 * 60 + 30);
  });

  it("finalizar com a duração corrigida; segundo envio não salva duas vezes e vai para o resumo", async () => {
    actAs(A);
    const [session] = await openSessions(A.id);
    // Treino esquecido (aberto ontem, sem "continuar"): a pessoa informa a duração real.
    const started = new Date(Date.now() - 20 * 3600_000);
    await db.update(t.workoutSessions).set({ startedAt: started, pausedSec: 0, pausedAt: null }).where(eq(t.workoutSessions.id, session!.id));
    expect(await treino.finishSession(form({ sessionId: session!.id, perceivedEffort: "7", durationMin: "0" }))).toMatchObject({ ok: false });
    expect(await treino.finishSession(form({ sessionId: session!.id, perceivedEffort: "7", durationMin: "999" }))).toMatchObject({ ok: false });
    const target = await redirectOf(treino.finishSession(form({ sessionId: session!.id, perceivedEffort: "7", durationMin: "48" })));
    expect(target).toBe(`/treino/resumo/${session!.id}`);
    const done = await sessionById(session!.id);
    expect(done).toMatchObject({ status: "concluida", durationSec: 48 * 60, perceivedEffort: 7, pausedAt: null });
    // O fim fica no horário do treino (início + duração + pausas), não 20 h depois.
    expect(done.finishedAt!.getTime() - done.startedAt.getTime()).toBe((48 * 60 + done.pausedSec) * 1000);

    expect(await redirectOf(treino.finishSession(form({ sessionId: session!.id, perceivedEffort: "3", durationMin: "10" })))).toBe(`/treino/resumo/${session!.id}`);
    expect(await sessionById(session!.id)).toMatchObject({ durationSec: 48 * 60, perceivedEffort: 7 });
    // Séries de um treino concluído não mudam pela tela do treino ao vivo.
    const set = await firstSet(session!.id);
    expect(await treino.saveSet(set.id, { reps: "99", loadKg: "99" }, true)).toMatchObject({ ok: false });
  });

  it("corrigir a duração de um treino concluído: só a dona, e dentro dos limites", async () => {
    actAs(A);
    const [done] = await db.select().from(t.workoutSessions).where(and(eq(t.workoutSessions.userId, A.id), eq(t.workoutSessions.status, "concluida")));
    actAs(B);
    expect(await treino.correctSessionDuration(form({ sessionId: done!.id, minutes: "30" }))).toMatchObject({ ok: false });
    actAs(A);
    expect(await treino.correctSessionDuration(form({ sessionId: done!.id, minutes: "500" }))).toMatchObject({ ok: false });
    expect(await treino.correctSessionDuration(form({ sessionId: done!.id, minutes: "35" }))).toMatchObject({ ok: true, message: "Duração corrigida." });
    expect((await sessionById(done!.id)).durationSec).toBe(35 * 60);
  });

  it("depois de concluir, dá para iniciar um novo treino normalmente", async () => {
    actAs(A);
    const target = await redirectOf(treino.startSession(null));
    const open = await openSessions(A.id);
    expect(open).toHaveLength(1);
    expect(target).toBe(`/treino/sessao/${open[0]!.id}`);
    await redirectOf(treino.discardSession(open[0]!.id));
    expect(await openSessions(A.id)).toHaveLength(0);
  });
});
