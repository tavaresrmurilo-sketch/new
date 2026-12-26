import { and, asc, eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { updateRoutine as updateAgendaRoutine } from "@/app/(app)/agenda/actions";
import { setThemeAction, updateRoutine } from "@/app/(app)/ajustes/actions";
import { clearAssistantMemories, deleteAssistantMemory } from "@/app/(app)/assistente/actions";
import * as recuperacao from "@/app/(app)/recuperacao/actions";
import { GET as exportData } from "@/app/api/export/route";
import { runLocalTurn } from "@/lib/ai/local";
import { addMemory, getMemories, MAX_MEMORIES } from "@/lib/ai/memory";
import { confirmPendingAction } from "@/lib/ai/pending";
import { buildContextBlock } from "@/lib/ai/prompt";
import { runTool } from "@/lib/ai/tools";
import type { ToolContext } from "@/lib/ai/types";
import { getProfile } from "@/lib/auth/session";
import { addDays, zonedNow } from "@/lib/dates";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { MEAL_SLOTS } from "@/lib/nutrition/slots";
import { THEME_COOKIE } from "@/lib/theme";
import { request } from "./request";
import { actAs, birthDateForAge, createUser, form, today, TZ, type TestUser } from "./helpers";

let A: TestUser;
let B: TestUser;
let teen: TestUser;

async function ctxFor(user: TestUser, age: number | null = 30): Promise<ToolContext> {
  const profile = (await getProfile(user.id))!;
  const [conv] = await db.insert(t.aiConversations).values({ userId: user.id, title: sealFor(user.id)("Teste da etapa 6") }).returning({ id: t.aiConversations.id });
  const now = zonedNow(TZ);
  return { userId: user.id, userName: "Pessoa Teste", profile, age, now, today: now.date, conversationId: conv!.id, memories: (await getMemories(user.id)).map((m) => m.content) };
}

/** Propõe pela ferramenta e confirma como a pessoa faria no cartão. */
async function proposeAndConfirm(user: TestUser, tool: string, input: Record<string, unknown>) {
  const ctx = await ctxFor(user);
  const outcome = await runTool(ctx, tool, input);
  expect(outcome.isError, outcome.content).toBeFalsy();
  expect(outcome.action?.status).toBe("pendente");
  return { outcome, result: await confirmPendingAction(user.id, ctx.profile, outcome.action!.id) };
}

const plansOf = (userId: string) => db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, userId)).orderBy(asc(t.workoutPlans.sortOrder));

beforeAll(async () => {
  A = await createUser({ onboarding: { importTemplates: undefined } });
  B = await createUser();
  teen = await createUser({ signup: { birthDate: birthDateForAge(15), guardianConsent: "on" }, onboarding: { goals: ["energia", "sono"] } });
});

describe("memória do assistente", () => {
  it("nada é guardado sem confirmação; depois de confirmar, entra no contexto da conversa", async () => {
    const ctx = await ctxFor(A);
    const outcome = await runTool(ctx, "propor_lembranca", { lembranca: "Prefiro treinar de manhã" });
    expect(outcome.action).toMatchObject({ type: "memoria", status: "pendente" });
    expect(await getMemories(A.id)).toHaveLength(0);

    expect(await confirmPendingAction(A.id, ctx.profile, outcome.action!.id)).toMatchObject({ ok: true });
    expect((await getMemories(A.id)).map((m) => m.content)).toEqual(["Prefiro treinar de manhã"]);

    const next = await ctxFor(A);
    expect(next.memories).toEqual(["Prefiro treinar de manhã"]);
    expect(buildContextBlock(next)).toContain("“Prefiro treinar de manhã”");
    // Repetir a mesma lembrança (com outra grafia) não cria proposta nova.
    expect(JSON.parse((await runTool(next, "propor_lembranca", { lembranca: "prefiro TREINAR de manha!" })).content)).toEqual({ jaGuardada: true });
  });

  it("isolamento: outra conta não vê nem apaga as lembranças de A", async () => {
    const [memory] = await getMemories(A.id);
    expect((await ctxFor(B)).memories).toEqual([]);
    actAs(B);
    expect(await deleteAssistantMemory(memory!.id)).toMatchObject({ ok: false });
    expect(await getMemories(A.id)).toHaveLength(1);
    // Nem confirmando uma proposta que não é dela.
    const ctxA = await ctxFor(A);
    const proposal = await runTool(ctxA, "propor_lembranca", { lembranca: "Trabalho em turnos" });
    expect(await confirmPendingAction(B.id, (await getProfile(B.id))!, proposal.action!.id)).toMatchObject({ ok: false });
    expect(await getMemories(B.id)).toHaveLength(0);
  });

  it("limite de lembranças, exclusão e limpeza total pela própria pessoa", async () => {
    for (let i = (await getMemories(A.id)).length; i < MAX_MEMORIES; i++) await addMemory(A.id, `Preferência número ${i}`);
    expect(await addMemory(A.id, "Mais uma")).toBe("full");
    const full = await runTool(await ctxFor(A), "propor_lembranca", { lembranca: "Outra lembrança" });
    expect(full.isError).toBe(true);

    actAs(A);
    const [first] = await getMemories(A.id);
    expect(await deleteAssistantMemory(first!.id)).toMatchObject({ ok: true });
    expect(await getMemories(A.id)).toHaveLength(MAX_MEMORIES - 1);
    expect(await clearAssistantMemories()).toMatchObject({ ok: true });
    expect(await getMemories(A.id)).toHaveLength(0);
  });

  it("modo básico: 'lembre que…' propõe a lembrança; com data vira tarefa", async () => {
    const memory = await runLocalTurn(await ctxFor(A), "Lembre que eu não como carne vermelha");
    expect(memory.actions).toHaveLength(1);
    expect(memory.actions[0]).toMatchObject({ type: "memoria", summary: "Lembrar: “Eu não como carne vermelha”" });
    const task = await runLocalTurn(await ctxFor(A), "Lembre que amanhã tenho dentista às 15h");
    expect(task.actions[0]?.type).toBe("tarefa");
  });

  it("a exportação de dados inclui as lembranças", async () => {
    await addMemory(A.id, "Gosto de treinar ouvindo música");
    actAs(A);
    const res = await exportData();
    const body = (await res.json()) as { assistant: { memories: Array<{ content: string }> } };
    expect(body.assistant.memories.map((m) => m.content)).toContain("Gosto de treinar ouvindo música");
  });
});

describe("fichas, rotina e lembretes pelo assistente", () => {
  it("plano pronto: cria as fichas nos dias de treino da pessoa, só depois de confirmar", async () => {
    const before = await plansOf(A.id);
    const ctx = await ctxFor(A);
    const outcome = await runTool(ctx, "propor_ficha", { plano_pronto: "academia-iniciante" });
    expect(outcome.action?.items?.length).toBeGreaterThan(0);
    expect(await plansOf(A.id)).toHaveLength(before.length);
    expect(await confirmPendingAction(A.id, ctx.profile, outcome.action!.id)).toMatchObject({ ok: true });
    const created = (await plansOf(A.id)).slice(before.length);
    expect(created.length).toBeGreaterThanOrEqual(2);
    // Corpo inteiro A e B alternados em seg/qua/sex (dias do onboarding).
    expect(created.flatMap((p) => p.weekdays).sort()).toEqual([1, 3, 5]);
  });

  it("ficha personalizada: só com exercícios da biblioteca; slug inventado é recusado", async () => {
    const ctx = await ctxFor(A);
    const bad = await runTool(ctx, "propor_ficha", { nome: "Inventada", exercicios: [{ slug: "voo-livre", series: 3, repeticoes: "10", descanso_seg: 60 }] });
    expect(bad.isError).toBe(true);
    expect(bad.content).toContain("voo-livre");

    const { result } = await proposeAndConfirm(A, "propor_ficha", {
      nome: "Pernas em casa",
      dias: [2, 4],
      exercicios: [
        { slug: "agachamento-peso-corporal", series: 3, repeticoes: "12-15", descanso_seg: 60 },
        { slug: "prancha-frontal", series: 3, repeticoes: "30s", descanso_seg: 45 },
      ],
    });
    expect(result).toMatchObject({ ok: true });
    const [plan] = (await plansOf(A.id)).filter((p) => p.name === "Pernas em casa");
    expect(plan).toMatchObject({ weekdays: [2, 4], isActive: true });
    const items = await db
      .select({ slug: t.exercises.slug, sets: t.workoutPlanExercises.sets, reps: t.workoutPlanExercises.reps })
      .from(t.workoutPlanExercises)
      .innerJoin(t.exercises, eq(t.exercises.id, t.workoutPlanExercises.exerciseId))
      .where(eq(t.workoutPlanExercises.planId, plan!.id))
      .orderBy(asc(t.workoutPlanExercises.position));
    expect(items).toEqual([
      { slug: "agachamento-peso-corporal", sets: 3, reps: "12-15" },
      { slug: "prancha-frontal", sets: 3, reps: "30s" },
    ]);
  });

  it("rotina de treino: muda dias, horário e duração", async () => {
    const { result } = await proposeAndConfirm(A, "propor_rotina_treino", { dias: [6, 2, 4, 2], horario: "06:30", duracao_min: 45 });
    expect(result).toMatchObject({ ok: true });
    expect(await getProfile(A.id)).toMatchObject({ gymDays: [2, 4, 6], gymTime: "06:30", gymDurationMin: 45, mealTimes: { pre_treino: { time: "05:30" }, pos_treino: { time: "07:45" } } });
  });

  it("rotina nos formulários: o pré e o pós-treino acompanham o treino, menos o que a pessoa escolheu", async () => {
    const user = await createUser();
    actAs(user);
    const send = async (save: typeof updateRoutine, changes: Record<string, string>) => {
      const p = (await getProfile(user.id))!;
      const fields: Record<string, string | string[]> = { wakeTime: p.wakeTime, sleepTime: p.sleepTime, gymDays: p.gymDays.map(String), gymTime: p.gymTime, gymDurationMin: String(p.gymDurationMin) };
      for (const slot of MEAL_SLOTS) {
        fields[`meal_${slot}`] = p.mealTimes[slot].time;
        if (p.mealTimes[slot].enabled) fields[`meal_${slot}_on`] = "on";
      }
      expect(await save(form({ ...fields, ...changes }))).toMatchObject({ ok: true });
      const { mealTimes } = (await getProfile(user.id))!;
      return [mealTimes.pre_treino.time, mealTimes.pos_treino.time, mealTimes.jantar.time];
    };
    expect(await send(updateRoutine, { gymTime: "19:00", gymDurationMin: "60" })).toEqual(["18:00", "20:30", "19:30"]);
    expect(await send(updateAgendaRoutine, { gymTime: "07:00", meal_pos_treino: "09:15" })).toEqual(["06:00", "09:15", "19:30"]);
    // Sem mudar o treino, vale exatamente o que foi enviado.
    expect(await send(updateRoutine, { meal_pre_treino: "15:00" })).toEqual(["15:00", "09:15", "19:30"]);
    // O horário escolhido (09:15) fica; o que é o padrão do app (15:00) volta a acompanhar.
    expect(await send(updateAgendaRoutine, { gymTime: "12:00" })).toEqual(["11:00", "09:15", "19:30"]);
  });

  it("lembretes: muda só o que foi pedido e preserva o resto", async () => {
    const before = (await getProfile(A.id))!.notificationPrefs;
    const { outcome, result } = await proposeAndConfirm(A, "propor_lembretes", { agua: true, agua_intervalo_min: 90, alongamento_horario: "07:15", silencio: true, silencio_inicio: "22:30", silencio_fim: "06:30" });
    expect(outcome.action?.items).toEqual(expect.arrayContaining(["Água: ligado, a cada 90 min", "Horário silencioso: 22:30–06:30"]));
    expect(result).toMatchObject({ ok: true });
    const after = (await getProfile(A.id))!.notificationPrefs;
    expect(after).toMatchObject({ hydration: true, hydrationIntervalMin: 90, stretchTime: "07:15", quietHours: true, quietStart: "22:30", quietEnd: "06:30" });
    expect(after.gym).toBe(before.gym);
    expect(after.meals).toBe(before.meals);

    const ctx = await ctxFor(A);
    expect((await runTool(ctx, "propor_lembretes", {})).isError).toBe(true);
    expect((await runTool(ctx, "propor_lembretes", { silencio: true, silencio_inicio: "23:00", silencio_fim: "23:00" })).isError).toBe(true);
  });

  it("modo básico: monta ficha, muda a rotina, liga lembrete e explica exercício", async () => {
    const plan = await runLocalTurn(await ctxFor(B), "Monte uma ficha de treino para mim");
    expect(plan.actions[0]).toMatchObject({ type: "ficha", status: "pendente" });
    expect(plan.text).toContain("Academia · iniciante");

    const routine = await runLocalTurn(await ctxFor(B), "Quero treinar de segunda a sexta às 7h");
    expect(routine.actions[0]).toMatchObject({ type: "rotina_treino" });
    expect(routine.actions[0]!.summary).toBe("Treinar seg, ter, qua, qui, sex às 07:00");
    // Um treino pontual não muda a rotina.
    expect((await runLocalTurn(await ctxFor(B), "vou treinar na sexta")).actions).toHaveLength(0);

    const reminder = await runLocalTurn(await ctxFor(B), "Ligue o lembrete de água a cada 2 horas");
    expect(reminder.actions[0]).toMatchObject({ type: "lembretes", items: ["Água: ligado, a cada 120 min"] });

    const explain = await runLocalTurn(await ctxFor(B), "Como faço prancha corretamente?");
    expect(explain.text).toMatch(/\*\*Prancha/);
    expect(explain.text).toContain("Como fazer:");
    expect(explain.actions).toHaveLength(0);
  });
});

describe("diário alimentar no assistente respeita a idade", () => {
  it("adulto vê valores aproximados; adolescente vê só os alimentos", async () => {
    for (const user of [A, teen]) {
      await db.insert(t.foodEntries).values({ userId: user.id, date: today(), slot: "almoco", source: "manual", name: "Arroz com feijão", quantityG: 200, kcal: 300, proteinG: 10, carbsG: 50, fatG: 5, fiberG: 6, sodiumMg: 300, estimated: true });
    }
    const adult = JSON.parse((await runTool(await ctxFor(A), "ver_diario_alimentar", {})).content);
    expect(adult.dias[0].totaisAproximados.kcal).toBeGreaterThanOrEqual(300);
    expect(JSON.stringify(adult)).toContain("Arroz com feijão");

    const minor = (await runTool(await ctxFor(teen, 15), "ver_diario_alimentar", {})).content;
    expect(minor).toContain("Arroz com feijão");
    expect(minor).not.toMatch(/kcal|totaisAproximados|proteina/);
  });
});

describe("água registrada offline", () => {
  it("o reenvio com o mesmo identificador não duplica; outro aparelho/registro soma normalmente", async () => {
    actAs(B);
    const total = async () =>
      (await db.select({ ml: t.hydrationLogs.amountMl }).from(t.hydrationLogs).where(and(eq(t.hydrationLogs.userId, B.id), eq(t.hydrationLogs.date, today())))).reduce((a, r) => a + r.ml, 0);
    const before = await total();
    expect(await recuperacao.addWater(250, today(), "offline-abc-123456")).toMatchObject({ ok: true });
    expect(await recuperacao.addWater(250, today(), "offline-abc-123456")).toMatchObject({ ok: true });
    expect(await total()).toBe(before + 250);
    expect(await recuperacao.addWater(300, today(), "offline-def-654321")).toMatchObject({ ok: true });
    expect(await total()).toBe(before + 550);
    // O mesmo identificador em outra conta é outro registro (índice por pessoa).
    actAs(A);
    expect(await recuperacao.addWater(250, today(), "offline-abc-123456")).toMatchObject({ ok: true, message: expect.stringContaining("250") });
  });

  it("registro feito offline vale para o dia em que foi feito (até 2 dias atrás); datas fora da janela caem em hoje", async () => {
    actAs(B);
    const yesterday = addDays(today(), -1);
    await recuperacao.addWater(400, yesterday, "offline-ontem-0001");
    const [row] = await db.select().from(t.hydrationLogs).where(and(eq(t.hydrationLogs.userId, B.id), eq(t.hydrationLogs.clientId, "offline-ontem-0001")));
    expect(row?.date).toBe(yesterday);
    await recuperacao.addWater(400, addDays(today(), 3), "offline-futuro-0001");
    await recuperacao.addWater(400, addDays(today(), -10), "offline-antigo-0001");
    const rows = await db.select().from(t.hydrationLogs).where(and(eq(t.hydrationLogs.userId, B.id), inArray(t.hydrationLogs.clientId, ["offline-futuro-0001", "offline-antigo-0001"])));
    expect(rows.map((r) => r.date)).toEqual([today(), today()]);
  });
});

describe("tema", () => {
  it("guarda a escolha num cookie de preferência e ignora valores desconhecidos", async () => {
    actAs(A);
    expect(await setThemeAction(form({ theme: "escuro" }))).toMatchObject({ ok: true, message: "Tema escuro ativado." });
    expect(request.cookies.get(THEME_COOKIE)).toBe("escuro");
    await setThemeAction(form({ theme: "roxo" }));
    expect(request.cookies.get(THEME_COOKIE)).toBe("claro"); // o padrão: fundo branco
  });
});
