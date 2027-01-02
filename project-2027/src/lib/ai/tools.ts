import "server-only";
import { z } from "zod";
import { getAgendaRange, getOpenTasks, getRestDaysBetween, isGymDay, planForWeekday } from "@/lib/data/agenda";
import { getFoodEntriesBetween, getMealsBetween, getNutritionKit, getRecipe, getShoppingList, suggestForSlot, toRecipeLike } from "@/lib/data/nutrition";
import { getHydrationTotal, getReadiness, getSleepLogs, getUpcomingRestDays } from "@/lib/data/recovery";
import { getProgressOverview } from "@/lib/data/progress";
import { getGoals, getPersonalRecords } from "@/lib/data/sports";
import { getWeeklySummary } from "@/lib/data/summary";
import { getActiveSession, getExerciseOptions, getLastPerformance, getPlansWithItems, getSessionsBetween, getStrengthBests } from "@/lib/data/training";
import { addDays, diffDays, formatDateBr, isValidDate, startOfWeek, weekdayLong, weekdayOf } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { EVENT_CATEGORIES, labelOf, TASK_CATEGORIES } from "@/lib/labels";
import { evaluateRecipe, pantryKeySet, safeSubstitutions } from "@/lib/nutrition/engine";
import { ALLERGEN_LABEL, DIET_LABEL, type Allergen, type DietaryPattern } from "@/lib/nutrition/ingredients";
import { getPantry } from "@/lib/data/nutrition";
import { daySchedule, MEAL_SLOTS, SLOT_LABEL, slotForNow } from "@/lib/nutrition/slots";
import { sumNutrients } from "@/lib/nutrition/foods";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { ageGroupOf, isMinorOrUnknown, sleepRange } from "@/lib/profile-options";
import { countSubscriptions } from "@/lib/push";
import { availableEquipment, canDoWith, EQUIPMENT_LABEL, findSubstitutes, missingEquipment } from "@/lib/training/equipment";
import { CATEGORY_LABEL, EXERCISE_LIBRARY, MUSCLE_GROUP_LABEL, type ExerciseCategory, type MuscleGroup } from "@/lib/training/exercise-library";
import { bestExerciseMatch, searchExercises } from "@/lib/training/exercise-search";
import { demoPatternFor } from "@/lib/training/demo-patterns";
import { findTemplateSet, TEMPLATE_BY_KEY, TEMPLATE_SETS, assignWeekdays } from "@/lib/training/templates";
import { getGoogleAccount } from "@/lib/google";
import { GOOGLE_NOTE, googleInAnswer } from "./google-share";
import { outsideText } from "./outside-text";
import { cleanMemory, getMemories, MAX_MEMORIES, memoryKey } from "./memory";
import { lastingText, matchBySubject, replacedMemory } from "./memory-match";
import { createPendingAction } from "./pending";
import { wrongDay } from "./said-day";
import { exerciseFacts, trainingFacts } from "./training-facts";
import type { ToolContext, ToolOutcome } from "./types";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Ferramentas do assistente. As de leitura consultam os dados reais da pessoa; as "propor_*"
 * apenas registram uma proposta que ela confirma (ou não) na tela.
 */

const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD").refine(isValidDate, "Data inválida");
const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const zSlot = z.enum(MEAL_SLOTS as [MealSlot, ...MealSlot[]]);

type AnyTool = {
  name: string;
  description: string;
  schema: z.ZodType;
  run: (ctx: ToolContext, input: never) => Promise<ToolOutcome>;
};

function tool<S extends z.ZodType>(def: { name: string; description: string; schema: S; run: (ctx: ToolContext, input: z.output<S>) => Promise<ToolOutcome> }): AnyTool {
  return def as unknown as AnyTool;
}

const json = (value: unknown): ToolOutcome => ({ content: JSON.stringify(value) });
const error = (message: string): ToolOutcome => ({ content: message, isError: true });
/** "05/01 (terça)": no cartão, o dia da semana deixa um engano de data à vista antes de confirmar. */
const br = (date: string) => `${formatDateBr(date).slice(0, 5)} (${weekdayLong(weekdayOf(date)).replace("-feira", "")})`;

function restSet(rows: Array<{ date: string }>) {
  return new Set(rows.map((r) => r.date));
}

/** Faixa de sono recomendada para a idade de quem conversa. */
const sleepRef = (ctx: ToolContext) => sleepRange(ageGroupOf(ctx.age));

/* ------------------------------- Consultas -------------------------------- */

const verAgenda = tool({
  name: "ver_agenda",
  description:
    "Mostra a agenda da pessoa entre duas datas (no máximo 14 dias): compromissos, treinos (com a ficha prevista), refeições planejadas, horários de acordar e dormir, descansos e tarefas com data. Use para responder sobre compromissos, para organizar o dia e antes de propor qualquer coisa com horário, evitando conflitos.",
  schema: z.object({
    inicio: zDate.describe("Primeiro dia (AAAA-MM-DD)."),
    fim: zDate.describe("Último dia (AAAA-MM-DD), até 13 dias depois do início."),
  }),
  async run(ctx, input) {
    if (input.fim < input.inicio) return error("A data final precisa ser igual ou posterior à inicial.");
    const end = diffDays(input.inicio, input.fim) > 13 ? addDays(input.inicio, 13) : input.fim;
    const google = googleInAnswer(await getGoogleAccount(ctx.userId), Boolean(ctx.external));
    const range = await getAgendaRange(ctx.userId, ctx.profile, input.inicio, end, { includeMeals: true, includeRoutine: true, includeGoogle: google === "incluida" });
    if (ctx.used && [...range.values()].some((day) => day.items.some((i) => i.kind === "google"))) ctx.used.google = true;
    const dias = [...range.entries()].map(([date, day]) => ({
      data: date,
      dia: weekdayLong(weekdayOf(date)),
      treino: day.gymDay ? { horario: ctx.profile.gymTime, ficha: day.plan?.name ?? null, feito: day.sessionDone } : null,
      descanso: day.restDay ? day.restDay.type : null,
      itens: day.items.map((i) => {
        // Os eventos do Google podem ter sido escritos por outra pessoa (convites).
        const text = (value: string) => (i.kind === "google" ? outsideText(value) : value);
        return { tipo: i.kind, titulo: text(i.title), inicio: i.start, fim: i.end, diaInteiro: i.allDay || undefined, feito: i.done || undefined, local: i.location ? text(i.location) : undefined };
      }),
      tarefasSemHorario: day.untimedTasks.map((t) => t.title),
    }));
    return json({ dias, googleAgenda: GOOGLE_NOTE[google] });
  },
});

const verTarefas = tool({
  name: "ver_tarefas",
  description: "Lista as tarefas abertas da pessoa (atrasadas, de hoje, futuras e sem data), com prioridade (1 alta, 2 média, 3 baixa), categoria e horário. Use para responder sobre pendências e para organizar o dia.",
  schema: z.object({}),
  async run(ctx) {
    const list = await getOpenTasks(ctx.userId);
    return json({
      total: list.length,
      tarefas: list.slice(0, 40).map((t) => ({
        titulo: t.title,
        data: t.dueDate,
        hora: t.dueTime,
        atrasada: t.dueDate ? t.dueDate < ctx.today : false,
        prioridade: t.priority,
        categoria: labelOf(TASK_CATEGORIES, t.category),
        repete: t.repeat !== "none" ? t.repeat : undefined,
        notas: t.notes ?? undefined,
      })),
    });
  },
});

const verTreino = tool({
  name: "ver_treino_do_dia",
  description:
    "Mostra o treino previsto para uma data: se é dia de treino, a ficha com exercícios, séries, repetições, carga-alvo e descanso, as cargas da última vez e se o treino já foi feito. Também informa descanso marcado. Use para 'qual é meu treino de hoje?' e perguntas sobre exercícios da ficha.",
  schema: z.object({ data: zDate.optional().describe("Data (AAAA-MM-DD). Padrão: hoje.") }),
  async run(ctx, input) {
    const date = input.data ?? ctx.today;
    const [rests, plans, done, active] = await Promise.all([
      getRestDaysBetween(ctx.userId, date, date),
      getPlansWithItems(ctx.userId, true),
      getSessionsBetween(ctx.userId, date, date),
      date === ctx.today ? getActiveSession(ctx.userId) : Promise.resolve(null),
    ]);
    const rest = rests[0] ?? null;
    const gym = isGymDay(ctx.profile, date, restSet(rests));
    const plan = planForWeekday(plans, weekdayOf(date));
    let nextGym: string | null = null;
    if (!gym) {
      for (let i = 1; i <= 7; i++) {
        const d = addDays(date, i);
        if (ctx.profile.gymDays.includes(weekdayOf(d))) {
          nextGym = d;
          break;
        }
      }
    }
    const items = plan?.items ?? [];
    const last = await getLastPerformance(ctx.userId, items.map((i) => i.exerciseId));
    return json({
      data: date,
      diaDaSemana: weekdayLong(weekdayOf(date)),
      diaDeTreino: gym,
      horario: gym ? ctx.profile.gymTime : null,
      duracaoMin: gym ? ctx.profile.gymDurationMin : null,
      descansoMarcado: rest ? { tipo: rest.type, notas: rest.notes } : null,
      proximoDiaDeTreino: nextGym,
      jaTreinou: done.length > 0,
      sessaoEmAndamento: active ? true : undefined,
      ficha: plan
        ? {
            nome: plan.name,
            orientacoes: plan.notes || undefined,
            exercicios: items.map((i) => {
              const l = last.get(i.exerciseId);
              return {
                nome: i.exercise.name,
                series: i.sets,
                repeticoes: i.reps,
                cargaAlvoKg: i.targetLoadKg ?? undefined,
                descansoSeg: i.restSeconds,
                observacoes: i.notes || undefined,
                ultimaVez: l ? { cargaKg: l.loadKg, reps: l.reps, data: l.date } : undefined,
              };
            }),
          }
        : null,
      fichasAtivas: plans.map((p) => p.name),
    });
  },
});

const sugerirRefeicoes = tool({
  name: "sugerir_refeicoes",
  description:
    "Sugere receitas do app para uma refeição, já filtradas pelas alergias e pelo padrão alimentar da pessoa e ordenadas pelo que ela tem em casa. Sem 'refeicao', usa a refeição mais próxima do horário atual (considerando pré e pós-treino nos dias de treino). Use para 'o que posso comer agora?' e para planejar refeições.",
  schema: z.object({
    refeicao: zSlot.optional().describe("cafe_da_manha, lanche_manha, almoco, lanche_tarde, pre_treino, pos_treino, jantar ou ceia."),
    data: zDate.optional().describe("Data (AAAA-MM-DD). Padrão: hoje."),
    so_com_o_que_tenho: z.boolean().optional().describe("true para mostrar só receitas que dá para fazer com o que há em casa (falta no máximo 1 item)."),
    tempo_max_min: z.number().int().min(5).max(120).optional().describe("Tempo máximo de preparo em minutos."),
    pular: z.array(z.string().uuid()).max(40).optional().describe("receita_id já sugeridos, quando a pessoa pedir outras opções."),
  }),
  async run(ctx, input) {
    const date = input.data ?? ctx.today;
    const rests = await getRestDaysBetween(ctx.userId, date, date);
    const gym = isGymDay(ctx.profile, date, restSet(rests));
    const schedule = daySchedule(ctx.profile.mealTimes, gym);
    const slot: MealSlot = input.refeicao ?? (date === ctx.today ? slotForNow(schedule, ctx.now.minutes) : (schedule[0]?.slot ?? "almoco"));
    const [kit, planned] = await Promise.all([getNutritionKit(ctx.userId, ctx.profile, ctx.today), getMealsBetween(ctx.userId, date, date)]);
    const list = suggestForSlot(kit, slot, { limit: 5, onlyWithPantry: input.so_com_o_que_tenho, maxPrepMinutes: input.tempo_max_min, excludeIds: input.pular });
    const guidance =
      slot === "pre_treino"
        ? "Pré-treino: algo leve e fácil de digerir 1 a 2 horas antes, com fonte de carboidrato (fruta, pão, aveia) e líquidos."
        : slot === "pos_treino"
          ? "Pós-treino: refeição ou lanche com proteína e carboidrato até 1 a 2 horas depois, além de água."
          : undefined;
    return json({
      refeicao: SLOT_LABEL[slot],
      slot,
      horario: ctx.profile.mealTimes[slot]?.time,
      diaDeTreino: gym,
      orientacao: guidance,
      jaPlanejadoParaEssaRefeicao: planned.filter((m) => m.slot === slot).map((m) => ({ titulo: m.title, status: m.status })),
      sugestoes: list.map((e) => ({
        receita_id: e.recipe.id,
        titulo: e.recipe.title,
        preparoMin: e.recipe.prepMinutes,
        temTudoEmCasa: e.missing.length === 0,
        faltando: e.missing.map((m) => m.name),
        avisos: e.warnings.length ? e.warnings : undefined,
        substituicoes: e.substitutionHints.length ? e.substitutionHints : undefined,
      })),
      itensEmCasa: kit.pantryNames.length,
    });
  },
});

const receitasComIngredientes = tool({
  name: "receitas_com_ingredientes",
  description:
    "Encontra receitas do app que dá para preparar com uma lista de ingredientes informada pela pessoa (por exemplo, o que ela acabou de dizer que tem). Itens básicos como sal, óleo e água contam como disponíveis. Resultados já respeitam alergias e padrão alimentar. Para usar a geladeira cadastrada no app, use sugerir_refeicoes ou ver_geladeira.",
  schema: z.object({
    ingredientes: z.array(z.string().min(1).max(60)).min(1).max(30).describe("Ingredientes disponíveis, em português."),
    refeicao: zSlot.optional().describe("Filtrar por refeição (opcional)."),
    tempo_max_min: z.number().int().min(5).max(120).optional(),
  }),
  async run(ctx, input) {
    const kit = await getNutritionKit(ctx.userId, ctx.profile, ctx.today);
    const pantry = pantryKeySet(input.ingredientes);
    const results = kit.recipeLikes
      .filter((r) => (!input.refeicao || r.slots.includes(input.refeicao)) && (!input.tempo_max_min || r.prepMinutes <= input.tempo_max_min))
      .map((r) => evaluateRecipe(r, pantry, kit.profile))
      .filter((e) => e.allowed)
      .sort((a, b) => a.missing.length - b.missing.length || b.coverage - a.coverage || a.recipe.prepMinutes - b.recipe.prepMinutes)
      .slice(0, 6);
    return json({
      receitas: results.map((e) => ({
        receita_id: e.recipe.id,
        titulo: e.recipe.title,
        preparoMin: e.recipe.prepMinutes,
        refeicoes: e.recipe.slots.map((s) => SLOT_LABEL[s as MealSlot] ?? s),
        faltando: e.missing.map((m) => m.name),
        substituicoes: e.substitutionHints.length ? e.substitutionHints : undefined,
      })),
    });
  },
});

const verReceita = tool({
  name: "ver_receita",
  description: "Mostra uma receita do app em detalhes: ingredientes (com o que falta em casa), modo de preparo passo a passo, substituições, dicas e alérgenos. Use quando a pessoa quiser preparar uma receita sugerida.",
  schema: z.object({ receita_id: z.string().uuid().describe("Identificador retornado pelas outras ferramentas.") }),
  async run(ctx, input) {
    const [recipe, pantry] = await Promise.all([getRecipe(ctx.userId, input.receita_id), getPantry(ctx.userId)]);
    if (!recipe) return error("Receita não encontrada.");
    const kit = { pantry: pantryKeySet(pantry.map((p) => p.name)) };
    const e = evaluateRecipe(toRecipeLike(recipe), kit.pantry, {
      allergies: ctx.profile.allergies,
      dietaryPattern: ctx.profile.dietaryPattern,
      dislikes: ctx.profile.dislikes,
      likes: ctx.profile.likes,
    });
    const missing = new Set(e.missing.map((m) => m.key));
    const safe = safeSubstitutions(recipe.substitutions, ctx.profile);
    return json({
      titulo: recipe.title,
      permitidaParaAPessoa: e.allowed,
      motivosDoBloqueio: e.allowed ? undefined : e.blockedReasons,
      preparoMin: recipe.prepMinutes,
      porcoes: recipe.servings,
      ingredientes: recipe.ingredients.map((i) => ({ nome: i.name, quantidade: i.quantity, opcional: i.optional || undefined, falta: missing.has(i.key) || undefined })),
      passos: recipe.steps,
      substituicoes: safe.length ? safe : undefined,
      dicas: recipe.tips || undefined,
      alergenos: recipe.allergens.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a),
      avisos: e.warnings.length ? e.warnings : undefined,
      link: `/nutricao/receitas/${recipe.id}`,
    });
  },
});

const verGeladeira = tool({
  name: "ver_geladeira",
  description: "Lista o que a pessoa cadastrou na geladeira, armário e freezer, e os itens pendentes da lista de compras.",
  schema: z.object({}),
  async run(ctx) {
    const [pantry, shopping] = await Promise.all([getPantry(ctx.userId), getShoppingList(ctx.userId)]);
    return json({
      emCasa: pantry.map((p) => ({ nome: p.name, local: p.location, quantidade: p.quantity ?? undefined, vence: p.expiresOn ?? undefined })),
      listaDeCompras: shopping.filter((s) => !s.checked).map((s) => ({ nome: s.name, quantidade: s.quantity ?? undefined })),
    });
  },
});

const verResumoSemanal = tool({
  name: "ver_resumo_semanal",
  description:
    "Resumo de uma semana (segunda a domingo) calculado com os registros da pessoa: treinos feitos e planejados, séries, volume, esforço, sono, hidratação, prontidão, dias com dor, hábitos, tarefas, diário, mobilidade e descansos. Traz também a semana anterior no mesmo intervalo de dias, para comparar. Use para 'como foi minha evolução nesta semana?'.",
  schema: z.object({ semana: zDate.optional().describe("Qualquer dia da semana desejada (AAAA-MM-DD). Padrão: semana atual.") }),
  async run(ctx, input) {
    const day = input.semana && input.semana <= ctx.today ? input.semana : ctx.today;
    const current = await getWeeklySummary(ctx.userId, ctx.profile, day, ctx.today, sleepRef(ctx));
    const prevStart = addDays(startOfWeek(day), -7);
    const prevCutoff = current.complete ? addDays(prevStart, 6) : addDays(prevStart, Math.max(0, current.elapsedDays - 1));
    const previous = await getWeeklySummary(ctx.userId, ctx.profile, prevStart, prevCutoff, sleepRef(ctx));
    return json({
      semanaAtual: current,
      semanaAnterior: previous,
      observacao: current.complete ? "Semana completa comparada com a semana anterior completa." : `Semana em andamento (${current.elapsedDays} de 7 dias), comparada com os mesmos dias da semana anterior.`,
      unidades: "sleepAvgMin em minutos; hydrationAvgMl em ml; volumeKg em kg; readinessAvg de 0 a 100; avgEffort de 1 a 10.",
    });
  },
});

const verEvolucao = tool({
  name: "ver_evolucao",
  description:
    "Visão geral da evolução individual: constância das últimas 8 semanas (treinos feitos e planejados, minutos, hábitos cumpridos, dias na meta de água, sono médio), semanas seguidas com treino, metas com progresso, marcas pessoais registradas e melhores cargas. Use para perguntas sobre progresso, metas, recordes e constância.",
  schema: z.object({}),
  async run(ctx) {
    const [progress, goals, records, strength] = await Promise.all([
      getProgressOverview(ctx.userId, ctx.profile, ctx.today),
      getGoals(ctx.userId),
      getPersonalRecords(ctx.userId),
      getStrengthBests(ctx.userId),
    ]);
    return json({
      semanas: progress.weeks.map((w) => ({
        inicio: w.weekStart,
        treinos: w.sessionsDone,
        planejados: w.sessionsPlanned,
        minutosDeTreino: w.trainingMinutes,
        habitosPct: w.habitsRate,
        diasNaMetaDeAguaPct: w.hydrationRate,
        sonoMedioMin: w.sleepAvgMin,
      })),
      semanasSeguidasComTreino: progress.weekStreak,
      semanasAtivas: `${progress.activeWeeks} de ${progress.weeks.length}`,
      metasAtivas: goals.filter((g) => g.status === "ativa").map((g) => ({ meta: g.title, atual: g.currentValue, alvo: g.targetValue, unidade: g.unit, prazo: g.targetDate })),
      metasConcluidas: goals.filter((g) => g.status === "concluida").length,
      marcasPessoais: records.slice(0, 12).map((r) => ({ marca: r.name, valor: r.value, unidade: r.unit, melhorQuando: r.betterDirection, data: r.date })),
      forca: strength.slice(0, 8).map((s) => ({ exercicio: s.name, melhorCargaKg: s.bestLoad, reps: s.reps, data: s.date })),
    });
  },
});

const verHistoricoDeTreinos = tool({
  name: "ver_historico_de_treinos",
  description:
    "Treinos concluídos num período (padrão: últimos 84 dias; no máximo 2 anos): total de treinos, séries, repetições, volume e minutos, com o período anterior de mesmo tamanho; séries e última vez de cada grupo muscular; exercícios cuja marca subiu, caiu ou está parada; recordes e datas dos treinos. Use para perguntas como 'quantos treinos fiz este ano?', 'onde mais evoluí?', 'o que estou deixando de treinar?' e antes de sugerir mudanças na ficha.",
  schema: z.object({
    inicio: zDate.optional().describe("Primeiro dia (AAAA-MM-DD). Padrão: 84 dias atrás."),
    fim: zDate.optional().describe("Último dia (AAAA-MM-DD). Padrão: hoje."),
  }),
  async run(ctx, input) {
    const end = input.fim && input.fim < ctx.today ? input.fim : ctx.today;
    const start = input.inicio ?? addDays(end, -83);
    if (end < start) return error("A data final precisa ser igual ou posterior à inicial.");
    const days = Math.min(731, diffDays(start, end) + 1);
    const from = addDays(end, 1 - days);
    const facts = await trainingFacts(ctx.userId, ctx.today, { start: from, end }, { start: addDays(from, -days), end: addDays(from, -1) });
    return json({ ...facts, ...(isMinorOrUnknown(ctx.age) ? { idade: "Menor de 18 anos: não sugira aumentar carga; fale de técnica, descanso e orientação de um profissional." } : {}) });
  },
});

const verEvolucaoDoExercicio = tool({
  name: "ver_evolucao_do_exercicio",
  description: "Evolução de um exercício que a pessoa já fez: primeira e última marca, maior carga, se está parado e as séries dos últimos treinos. Use para 'evoluí no supino?', 'quanto eu pegava no agachamento?' ou antes de falar da carga de um exercício.",
  schema: z.object({ exercicio: z.string().trim().min(2).max(80).describe("Nome do exercício, como a pessoa disse.") }),
  async run(ctx, input) {
    const facts = await exerciseFacts(ctx.userId, ctx.today, input.exercicio);
    return json({ ...facts, ...(isMinorOrUnknown(ctx.age) ? { idade: "Menor de 18 anos: não sugira aumentar carga." } : {}) });
  },
});

const verRecuperacao = tool({
  name: "ver_recuperacao",
  description: "Prontidão de hoje (check-in e sono), sono das últimas 7 noites, água de hoje em relação à meta e descansos planejados para os próximos dias. Use para perguntas sobre cansaço, sono, recuperação e se vale treinar pesado hoje.",
  schema: z.object({}),
  async run(ctx) {
    const [{ readiness, hasCheckin, hasSleep }, sleeps, water, rests] = await Promise.all([
      getReadiness(ctx.userId, ctx.today, sleepRef(ctx).min),
      getSleepLogs(ctx.userId, addDays(ctx.today, -6), ctx.today),
      getHydrationTotal(ctx.userId, ctx.today),
      getUpcomingRestDays(ctx.userId, ctx.today, addDays(ctx.today, 7)),
    ]);
    return json({
      prontidao: { nota: readiness.score, nivel: readiness.level, dor: readiness.painFlag, recomendacoes: readiness.recommendations, temCheckinHoje: hasCheckin, temSonoHoje: hasSleep },
      sono7noites: sleeps.map((s) => ({ data: s.date, dormiu: s.bedtime, acordou: s.wakeTime, minutos: s.durationMin, qualidade: s.quality })),
      aguaHojeMl: water,
      metaAguaMl: ctx.profile.hydrationGoalMl,
      sonoRecomendado: sleepRef(ctx).text,
      descansosPlanejados: rests.map((r) => ({ data: r.date, tipo: r.type })),
    });
  },
});

/* -------------------------------- Propostas ------------------------------- */

const REPEAT = {
  todo_dia: { value: "daily", text: "todo dia" },
  toda_semana: { value: "weekly", text: "toda semana" },
  todo_mes: { value: "monthly", text: "todo mês" },
} as const;

const proporTarefa = tool({
  name: "propor_tarefa",
  description: "Propõe criar uma tarefa. Não cria nada: a pessoa vê um cartão e confirma. Use quando ela pedir para lembrar ou anotar algo, ou ao organizar o dia (uma chamada por tarefa).",
  schema: z.object({
    titulo: z.string().min(2).max(160),
    data: zDate.optional().describe("Data (AAAA-MM-DD), se houver."),
    hora: zTime.optional().describe("Horário (HH:MM), se houver."),
    repetir: z.enum(["todo_dia", "toda_semana", "todo_mes"]).optional().describe("Só se a pessoa pedir repetição (exige data)."),
    prioridade: z.number().int().min(1).max(3).optional().describe("1 alta, 2 média (padrão), 3 baixa."),
    categoria: z.enum(TASK_CATEGORIES.map((c) => c.value) as [string, ...string[]]).optional(),
    observacoes: z.string().max(500).optional(),
  }),
  async run(ctx, input) {
    if (input.data && input.data < ctx.today) return error("A data já passou. Confirme a data com a pessoa.");
    const summary = `Criar tarefa “${input.titulo}”${input.data ? ` para ${br(input.data)}` : ""}${input.data && input.hora ? ` às ${input.hora}` : ""}${input.data && input.repetir ? `, ${REPEAT[input.repetir].text}` : ""}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "tarefa", {
      title: input.titulo,
      dueDate: input.data ?? null,
      dueTime: input.data ? (input.hora ?? null) : null,
      priority: input.prioridade ?? 2,
      category: input.categoria ?? "pessoal",
      notes: input.observacoes ?? null,
      repeat: input.data && input.repetir ? REPEAT[input.repetir].value : "none",
    }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
  },
});

const proporCompromisso = tool({
  name: "propor_compromisso",
  description: "Propõe adicionar um compromisso à agenda (consulta, aula, viagem, evento etc.). Não cria nada até a pessoa confirmar. Verifique conflitos com ver_agenda antes.",
  schema: z.object({
    titulo: z.string().min(2).max(120),
    data: zDate,
    inicio: zTime.optional(),
    fim: zTime.optional(),
    categoria: z.enum(EVENT_CATEGORIES.map((c) => c.value) as [string, ...string[]]).optional(),
    local: z.string().max(160).optional(),
    repetir: z.enum(["todo_dia", "toda_semana", "todo_mes"]).optional().describe("Só se a pessoa pedir repetição; data é a primeira vez."),
    observacoes: z.string().max(500).optional(),
  }),
  async run(ctx, input) {
    if (input.data < ctx.today) return error("A data já passou. Confirme a data com a pessoa.");
    if (input.inicio && input.fim && input.fim <= input.inicio) return error("O horário de fim precisa ser depois do início.");
    const summary = `Adicionar “${input.titulo}” em ${br(input.data)}${input.inicio ? `, ${input.inicio}${input.fim ? `–${input.fim}` : ""}` : " (dia inteiro)"}${input.repetir ? `, ${REPEAT[input.repetir].text}` : ""}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "compromisso", {
      title: input.titulo,
      date: input.data,
      startTime: input.inicio ?? null,
      endTime: input.inicio ? (input.fim ?? null) : null,
      category: input.categoria ?? "pessoal",
      location: input.local ?? null,
      notes: input.observacoes ?? null,
      repeat: input.repetir ? REPEAT[input.repetir].value : "none",
    }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
  },
});

const proporRefeicao = tool({
  name: "propor_refeicao",
  description: "Propõe planejar uma refeição em uma data, de preferência com uma receita do app (receita_id). Receitas com alérgenos da pessoa são recusadas. Não grava nada até ela confirmar.",
  schema: z.object({
    data: zDate,
    refeicao: zSlot,
    receita_id: z.string().uuid().optional().describe("Receita do app (recomendado)."),
    titulo: z.string().min(2).max(120).optional().describe("Descrição livre, se não for uma receita do app."),
    observacoes: z.string().max(300).optional(),
  }),
  async run(ctx, input) {
    if (input.data < ctx.today || input.data > addDays(ctx.today, 14)) return error("Planeje refeições entre hoje e os próximos 14 dias.");
    let title = input.titulo ?? "";
    if (input.receita_id) {
      const recipe = await getRecipe(ctx.userId, input.receita_id);
      if (!recipe) return error("Receita não encontrada.");
      const e = evaluateRecipe(toRecipeLike(recipe), new Set(), { allergies: ctx.profile.allergies, dietaryPattern: ctx.profile.dietaryPattern, dislikes: ctx.profile.dislikes, likes: ctx.profile.likes });
      if (!e.allowed) return error(`Receita bloqueada para esta pessoa: ${e.blockedReasons.join("; ")}.`);
      title = recipe.title;
    }
    if (!title) return error("Informe receita_id ou titulo.");
    const summary = `Planejar ${SLOT_LABEL[input.refeicao].toLowerCase()} de ${br(input.data)}: ${title}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "refeicao", {
      date: input.data,
      slot: input.refeicao,
      recipeId: input.receita_id ?? null,
      title: input.receita_id ? null : title,
      notes: input.observacoes ?? null,
    }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
  },
});

const proporCompras = tool({
  name: "propor_lista_de_compras",
  description: "Propõe adicionar itens à lista de compras (por exemplo, o que falta para uma receita). Não altera nada até a pessoa confirmar.",
  schema: z.object({
    itens: z
      .array(z.object({ nome: z.string().min(1).max(60), quantidade: z.string().max(40).optional() }))
      .min(1)
      .max(30),
  }),
  async run(ctx, input) {
    const names = input.itens.map((i) => (i.quantidade ? `${i.nome} (${i.quantidade})` : i.nome));
    const summary = `Adicionar ${input.itens.length} ${input.itens.length === 1 ? "item" : "itens"} à lista de compras`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "compras", { items: input.itens.map((i) => ({ name: i.nome, quantity: i.quantidade ?? null })) }, summary, names);
    return { content: `Proposta registrada (${summary}: ${names.join(", ")}). Aguardando confirmação.`, action };
  },
});

const proporGeladeira = tool({
  name: "propor_itens_geladeira",
  description: "Propõe cadastrar itens que a pessoa disse ter em casa (geladeira, armário ou freezer), para melhorar as sugestões. Não altera nada até ela confirmar.",
  schema: z.object({ itens: z.array(z.string().min(1).max(60)).min(1).max(30) }),
  async run(ctx, input) {
    const summary = `Cadastrar ${input.itens.length} ${input.itens.length === 1 ? "item" : "itens"} em casa`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "geladeira", { items: input.itens }, summary, input.itens);
    return { content: `Proposta registrada (${summary}: ${input.itens.join(", ")}). Aguardando confirmação.`, action };
  },
});

const proporDescanso = tool({
  name: "propor_descanso",
  description: "Propõe marcar um dia de descanso (total ou ativo). Em dias de treino, isso tira o treino da agenda. Não altera nada até a pessoa confirmar. Útil quando ela relata dor, cansaço extremo ou um compromisso que impede o treino.",
  schema: z.object({
    data: zDate,
    tipo: z.enum(["total", "ativo"]),
    observacoes: z.string().max(300).optional(),
  }),
  async run(ctx, input) {
    if (input.data < ctx.today) return error("A data já passou.");
    const summary = `Marcar descanso ${input.tipo} em ${br(input.data)}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "descanso", { date: input.data, type: input.tipo, notes: input.observacoes ?? null }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
  },
});

/* ------------------------- Treino, alimentação e memória ------------------------- */

const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const daysText = (days: number[]) => (days.length ? [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAY_SHORT[d]).join(", ") : "sem dia fixo");
const groupLabel = (g: string) => MUSCLE_GROUP_LABEL[g as MuscleGroup] ?? g;
const zWeekday = z.number().int().min(0).max(6);
const MUSCLE_GROUPS = Object.keys(MUSCLE_GROUP_LABEL) as [MuscleGroup, ...MuscleGroup[]];
const TEMPLATE_KEYS: [string, ...string[]] = ["misto-iniciante", "misto-intermediario", "misto-avancado", ...TEMPLATE_SETS.map((t) => t.key)];
const LIBRARY_BY_SLUG = new Map(EXERCISE_LIBRARY.map((e) => [e.slug, e]));

const buscarExercicios = tool({
  name: "buscar_exercicios",
  description:
    "Procura exercícios na biblioteca do app (e nos criados pela pessoa) por nome ou grupo muscular e informa se dá para fazer cada um com os equipamentos dela. Use para sugerir exercícios e, antes de propor_ficha, para obter os códigos (slug) — só exercícios da biblioteca têm slug.",
  schema: z.object({
    busca: z.string().max(80).optional().describe("Nome ou parte do nome (ex.: agachamento, remada, prancha)."),
    grupo: z.enum(MUSCLE_GROUPS).optional().describe("Grupo muscular."),
    so_possiveis: z.boolean().optional().describe("true para mostrar só o que dá para fazer com os equipamentos da pessoa."),
  }),
  async run(ctx, input) {
    const pool = await getExerciseOptions(ctx.userId);
    const { tags, informed } = availableEquipment(ctx.profile.equipment, ctx.profile.trainingPlace);
    let list = input.grupo ? pool.filter((e) => e.muscleGroup === input.grupo) : pool;
    if (input.busca?.trim()) list = searchExercises(list, input.busca, 40);
    if (input.so_possiveis) list = list.filter((e) => canDoWith(e.equipment, tags));
    return json({
      equipamentos: informed ? "informados pela pessoa em Ajustes" : "padrão para o local de treino (a pessoa não informou os seus)",
      total: list.length,
      exercicios: list.slice(0, 20).map((e) => {
        const missing = missingEquipment(e.equipment, tags);
        return {
          slug: e.userId ? undefined : (e.slug ?? undefined),
          nome: e.name,
          grupo: groupLabel(e.muscleGroup),
          categoria: CATEGORY_LABEL[e.category as ExerciseCategory] ?? e.category,
          equipamento: e.equipment,
          registro: e.measure === "tempo" ? "tempo" : "repetições",
          possivel: missing.length === 0,
          faltando: missing.length ? missing.map((t) => EQUIPMENT_LABEL[t]) : undefined,
          criadoPelaPessoa: e.userId ? true : undefined,
        };
      }),
    });
  },
});

const explicarExercicio = tool({
  name: "explicar_exercicio",
  description:
    "Explica um exercício com os textos da biblioteca do app: como fazer, cuidados de segurança, benefício, equipamento e alternativas possíveis com os equipamentos da pessoa. Use para 'como faço…?' e 'para que serve…?'. Baseie a explicação nesses textos e não invente variações arriscadas.",
  schema: z.object({ exercicio: z.string().min(2).max(80).describe("Nome do exercício, como a pessoa escreveu.") }),
  async run(ctx, input) {
    const [pool, plans] = await Promise.all([getExerciseOptions(ctx.userId), getPlansWithItems(ctx.userId, true)]);
    // "Como faço agachamento?": vale o agachamento que está na ficha da pessoa.
    const mine = new Set(plans.flatMap((p) => p.items.map((i) => i.exerciseId)));
    const match = bestExerciseMatch(pool, input.exercicio, (e) => mine.has(e.id));
    if (!match) {
      return json({
        encontrado: false,
        parecidos: searchExercises(pool, input.exercicio, 5).map((e) => e.name),
        observacao: "O exercício não está na biblioteca do app. Se explicar, deixe claro que é uma orientação geral e recomende a orientação de um profissional de educação física.",
      });
    }
    const { tags } = availableEquipment(ctx.profile.equipment, ctx.profile.trainingPlace);
    const missing = missingEquipment(match.equipment, tags);
    const alternatives = findSubstitutes(match, pool, tags, 4).filter((s) => s.doable);
    return json({
      encontrado: true,
      nome: match.name,
      grupo: groupLabel(match.muscleGroup),
      categoria: CATEGORY_LABEL[match.category as ExerciseCategory] ?? match.category,
      equipamento: match.equipment,
      registro: match.measure === "tempo" ? "tempo" : "repetições",
      comoFazer: match.instructions || undefined,
      seguranca: match.safetyTips || undefined,
      beneficio: match.benefit || undefined,
      possivelComSeusEquipamentos: missing.length === 0,
      faltando: missing.length ? missing.map((t) => EQUIPMENT_LABEL[t]) : undefined,
      alternativas: alternatives.map((a) => a.name),
      demonstracaoAnimadaNoApp: !match.userId && demoPatternFor(match.slug) ? "Treino › Exercícios" : undefined,
      outrosParecidos: searchExercises(pool, input.exercicio, 4).filter((e) => e.id !== match.id).map((e) => e.name),
    });
  },
});

const proporFicha = tool({
  name: "propor_ficha",
  description: `Propõe criar fichas de treino; nada é criado até a pessoa confirmar. Duas formas: (1) plano_pronto — conjunto revisado do app, distribuído nos dias de treino da pessoa (prefira esta opção para iniciantes). Códigos: ${TEMPLATE_SETS.map((t) => `${t.key} (${t.description})`).join("; ")}; misto-<nível> combina academia e casa. (2) ficha personalizada — nome, dias e exercícios da biblioteca (slugs obtidos com buscar_exercicios). Respeite nível, local, equipamentos e limitações do perfil.`,
  schema: z.object({
    plano_pronto: z.enum(TEMPLATE_KEYS).optional(),
    nome: z.string().min(2).max(80).optional().describe("Nome da ficha personalizada."),
    foco: z.string().max(160).optional(),
    dias: z.array(zWeekday).max(7).optional().describe("Dias da semana da ficha personalizada: 0 domingo, 1 segunda … 6 sábado."),
    exercicios: z
      .array(
        z.object({
          slug: z.string().min(1).max(80),
          series: z.number().int().min(1).max(12),
          repeticoes: z.string().min(1).max(20).describe('Ex.: "8-12", "10" ou "30s".'),
          descanso_seg: z.number().int().min(0).max(600),
        }),
      )
      .max(12)
      .optional(),
  }),
  async run(ctx, input) {
    if (input.plano_pronto) {
      const set = findTemplateSet(input.plano_pronto);
      if (!set) return error("Plano pronto não encontrado.");
      const distribution = assignWeekdays(set, ctx.profile.gymDays);
      const lines = distribution.map((d) => `${TEMPLATE_BY_KEY.get(d.key)?.name ?? d.key} — ${daysText(d.weekdays)}`);
      const summary = `Criar as fichas do plano “${set.name}”`;
      const action = await createPendingAction(ctx.userId, ctx.conversationId, "ficha", { templateSet: set.key, plan: null }, summary, lines);
      return { content: `Proposta registrada (${summary}: ${lines.join("; ")}). Aguardando confirmação.`, action };
    }
    if (!input.nome || !input.exercicios?.length) return error("Informe plano_pronto ou nome e exercicios da ficha personalizada.");
    const unknown = input.exercicios.filter((i) => !LIBRARY_BY_SLUG.has(i.slug)).map((i) => i.slug);
    if (unknown.length) return error(`Slugs que não existem na biblioteca: ${unknown.join(", ")}. Use buscar_exercicios.`);
    const { tags } = availableEquipment(ctx.profile.equipment, ctx.profile.trainingPlace);
    const notDoable = input.exercicios.map((i) => LIBRARY_BY_SLUG.get(i.slug)!).filter((e) => !canDoWith(e.equipment, tags)).map((e) => e.name);
    const days = [...new Set(input.dias ?? [])];
    const lines = input.exercicios.map((i) => `${LIBRARY_BY_SLUG.get(i.slug)!.name} — ${i.series} × ${i.repeticoes}`);
    const summary = `Criar a ficha “${input.nome}” (${daysText(days)}) com ${lines.length} ${lines.length === 1 ? "exercício" : "exercícios"}`;
    const action = await createPendingAction(
      ctx.userId,
      ctx.conversationId,
      "ficha",
      {
        templateSet: null,
        plan: {
          name: input.nome,
          focus: input.foco ?? "",
          weekdays: days,
          items: input.exercicios.map((i) => ({ slug: i.slug, sets: i.series, reps: i.repeticoes, restSeconds: i.descanso_seg })),
        },
      },
      summary,
      lines,
    );
    const warning = notDoable.length ? ` Atenção: pelos equipamentos informados, a pessoa pode não conseguir fazer ${notDoable.join(", ")}.` : "";
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.${warning}`, action };
  },
});

const REMINDER_FIELDS = {
  agua: "hydration",
  agua_intervalo_min: "hydrationIntervalMin",
  alongamento: "stretch",
  alongamento_horario: "stretchTime",
  habitos: "habits",
  habitos_horario: "habitsTime",
  sono: "sleep",
  sono_antecedencia_min: "sleepMinutesBefore",
  refeicoes: "meals",
  treino: "gym",
  treino_antecedencia_min: "gymMinutesBefore",
  movimento: "movement",
  movimento_horario: "movementTime",
  silencio: "quietHours",
  silencio_inicio: "quietStart",
  silencio_fim: "quietEnd",
  maximo_por_dia: "maxPerDay",
} as const;

const onOff = (v: boolean) => (v ? "ligado" : "desligado");

const proporLembretes = tool({
  name: "propor_lembretes",
  description:
    "Propõe ligar, desligar ou ajustar lembretes (água, alongamento, hábitos, sono, refeições, treino, movimento em dias sem treino), o horário silencioso e o limite diário. Só muda o que for informado; nada muda até a pessoa confirmar. Os lembretes chegam como notificação nos aparelhos em que ela ativou as notificações (Ajustes › Notificações).",
  schema: z.object({
    agua: z.boolean().optional(),
    agua_intervalo_min: z.number().int().min(60).max(240).optional().describe("Intervalo entre lembretes de água, em minutos."),
    alongamento: z.boolean().optional(),
    alongamento_horario: zTime.optional(),
    habitos: z.boolean().optional(),
    habitos_horario: zTime.optional(),
    sono: z.boolean().optional(),
    sono_antecedencia_min: z.number().int().min(0).max(120).optional().describe("Minutos antes do horário de dormir."),
    refeicoes: z.boolean().optional(),
    treino: z.boolean().optional(),
    treino_antecedencia_min: z.number().int().min(0).max(180).optional().describe("Minutos antes do treino."),
    movimento: z.boolean().optional().describe("Convite para se movimentar nos dias sem treino."),
    movimento_horario: zTime.optional(),
    silencio: z.boolean().optional().describe("Horário silencioso (compromissos e tarefas com horário continuam avisando)."),
    silencio_inicio: zTime.optional(),
    silencio_fim: zTime.optional(),
    maximo_por_dia: z.number().int().min(0).max(20).optional().describe("Máximo de lembretes por dia (0 = sem limite)."),
  }),
  async run(ctx, input) {
    const changes: Record<string, boolean | number | string> = {};
    for (const [key, field] of Object.entries(REMINDER_FIELDS)) {
      const value = input[key as keyof typeof input];
      if (value !== undefined) changes[field] = value;
    }
    if (Object.keys(changes).length === 0) return error("Nenhuma alteração informada.");
    const merged = { ...DEFAULT_NOTIFICATION_PREFS, ...ctx.profile.notificationPrefs, ...changes };
    if (merged.quietHours && merged.quietStart === merged.quietEnd) return error("O horário silencioso precisa ter início e fim diferentes.");
    const lines: string[] = [];
    if (input.agua !== undefined || input.agua_intervalo_min !== undefined) lines.push(`Água: ${onOff(merged.hydration)}${merged.hydration ? `, a cada ${merged.hydrationIntervalMin} min` : ""}`);
    if (input.alongamento !== undefined || input.alongamento_horario) lines.push(`Alongamento: ${onOff(merged.stretch)}${merged.stretch ? ` às ${merged.stretchTime}` : ""}`);
    if (input.habitos !== undefined || input.habitos_horario) lines.push(`Hábitos: ${onOff(merged.habits)}${merged.habits ? ` às ${merged.habitsTime}` : ""}`);
    if (input.sono !== undefined || input.sono_antecedencia_min !== undefined) lines.push(`Hora de dormir: ${onOff(merged.sleep)}${merged.sleep ? `, ${merged.sleepMinutesBefore} min antes` : ""}`);
    if (input.refeicoes !== undefined) lines.push(`Refeições: ${onOff(merged.meals)}`);
    if (input.treino !== undefined || input.treino_antecedencia_min !== undefined) lines.push(`Treino: ${onOff(merged.gym)}${merged.gym ? `, ${merged.gymMinutesBefore} min antes` : ""}`);
    if (input.movimento !== undefined || input.movimento_horario) lines.push(`Movimento em dias sem treino: ${onOff(merged.movement)}${merged.movement ? ` às ${merged.movementTime}` : ""}`);
    if (input.silencio !== undefined || input.silencio_inicio || input.silencio_fim) lines.push(`Horário silencioso: ${merged.quietHours ? `${merged.quietStart}–${merged.quietEnd}` : "desligado"}`);
    if (input.maximo_por_dia !== undefined) lines.push(`Limite diário: ${merged.maxPerDay ? `${merged.maxPerDay} lembretes` : "sem limite"}`);
    const devices = await countSubscriptions(ctx.userId);
    const summary = "Atualizar lembretes";
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "lembretes", { changes }, summary, lines);
    const note = devices === 0 ? " Observação: nenhum aparelho com notificações ativadas nesta conta; oriente a ativar em Ajustes › Notificações." : "";
    return { content: `Proposta registrada (${lines.join("; ")}). Aguardando confirmação.${note}`, action };
  },
});

const proporRotinaTreino = tool({
  name: "propor_rotina_treino",
  description:
    "Propõe definir os dias da semana e o horário dos treinos (e, se informado, a duração). Isso muda a agenda, o lembrete de treino e a distribuição das fichas. Consulte a agenda antes para evitar conflitos. Nada muda até a pessoa confirmar.",
  schema: z.object({
    dias: z.array(zWeekday).min(1).max(7).describe("0 domingo, 1 segunda … 6 sábado."),
    horario: zTime,
    duracao_min: z.number().int().min(10).max(240).optional(),
  }),
  async run(ctx, input) {
    const days = [...new Set(input.dias)].sort((a, b) => a - b);
    const summary = `Treinar ${daysText(days)} às ${input.horario}${input.duracao_min ? ` (${input.duracao_min} min)` : ""}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "rotina_treino", { gymDays: days, gymTime: input.horario, gymDurationMin: input.duracao_min ?? null }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
  },
});

const verDiarioAlimentar = tool({
  name: "ver_diario_alimentar",
  description:
    "Mostra o que a pessoa registrou no diário alimentar, por refeição, em um dia ou em até 7 dias. Para adultos inclui valores aproximados de energia e macronutrientes; para menores de 18 anos (ou idade não informada) mostra só os alimentos, sem calorias. Use para analisar a alimentação registrada e sugerir ajustes gerais.",
  schema: z.object({
    inicio: zDate.optional().describe("Primeiro dia (AAAA-MM-DD). Padrão: hoje."),
    fim: zDate.optional().describe("Último dia (AAAA-MM-DD), no máximo 6 dias depois do início."),
  }),
  async run(ctx, input) {
    const end = [input.fim ?? input.inicio ?? ctx.today, ctx.today].sort()[0];
    let start = input.inicio && input.inicio <= end ? input.inicio : end;
    if (diffDays(start, end) > 6) start = addDays(end, -6);
    const minor = isMinorOrUnknown(ctx.age);
    const entries = await getFoodEntriesBetween(ctx.userId, start, end);
    const dates = [...new Set(entries.map((e) => e.date))].sort();
    return json({
      periodo: { inicio: start, fim: end },
      diasComRegistro: dates.length,
      dias: dates.map((date) => {
        const list = entries.filter((e) => e.date === date);
        const slots = MEAL_SLOTS.filter((slot) => list.some((e) => e.slot === slot));
        const day: Record<string, unknown> = {
          data: date,
          refeicoes: slots.map((slot) => ({
            refeicao: SLOT_LABEL[slot],
            itens: list
              .filter((e) => e.slot === slot)
              .map((e) => ({ alimento: e.name, porcao: e.portionLabel ?? undefined, estimado: e.estimated || undefined, kcal: minor || e.kcal === null ? undefined : Math.round(e.kcal) })),
          })),
        };
        if (!minor) {
          const { totals, incomplete } = sumNutrients(list.map((e) => ({ kcal: e.kcal, proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG, fiberG: e.fiberG, sodiumMg: e.sodiumMg, calciumMg: 0, ironMg: 0 })));
          day.totaisAproximados = {
            kcal: Math.round(totals.kcal),
            proteinaG: Math.round(totals.proteinG),
            carboidratosG: Math.round(totals.carbsG),
            gorduraG: Math.round(totals.fatG),
            fibraG: Math.round(totals.fiberG),
            incompleto: incomplete || undefined,
          };
        }
        return day;
      }),
      observacao: minor
        ? "Pessoa menor de 18 anos (ou idade não informada): sem calorias nem macronutrientes. Fale de variedade, regularidade e grupos de alimentos."
        : "Valores aproximados (TACO e rótulos); registros por foto ou manuais são estimativas, não medições.",
    });
  },
});

const proporLembranca = tool({
  name: "propor_lembranca",
  description:
    "Propõe guardar na memória do assistente uma preferência ou informação duradoura que a pessoa pediu para lembrar (ex.: 'prefiro treinar de manhã', 'trabalho em turnos'). Se contrariar uma lembrança antiga do mesmo assunto, a proposta já é de troca. Use só quando ela pedir ou concordar. Não guarde senhas, documentos, dados de outras pessoas nem detalhes de saúde além do que ela pediu. A memória vale só para esta conta. Nada é guardado até a pessoa confirmar.",
  schema: z.object({ lembranca: z.string().min(3).max(200).describe("Frase curta e objetiva.") }),
  async run(ctx, input) {
    const content = cleanMemory(lastingText(input.lembranca));
    if (content.length < 3) return error("Lembrança vazia.");
    if (ctx.memories.some((m) => memoryKey(m) === memoryKey(content))) return json({ jaGuardada: true });
    const old = replacedMemory(await getMemories(ctx.userId), input.lembranca);
    if (!old && ctx.memories.length >= MAX_MEMORIES) return error(`A memória está cheia (${MAX_MEMORIES} lembranças). Peça para a pessoa apagar algumas em Ajustes › Assistente.`);
    const summary = old ? `Trocar “${old.content}” por “${content}”` : `Lembrar: “${content}”`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "memoria", { content, replaces: old?.id ?? null }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
  },
});

const proporEsquecer = tool({
  name: "propor_esquecer_lembranca",
  description: "Propõe apagar uma lembrança confirmada, quando a pessoa pedir para esquecer. Nada é apagado até ela confirmar.",
  schema: z.object({
    lembranca: z.string().min(2).max(200).optional().describe("A lembrança, como está no contexto."),
    todas: z.boolean().optional().describe("true só se ela pedir para esquecer tudo."),
  }),
  async run(ctx, input) {
    const stored = await getMemories(ctx.userId);
    if (!stored.length) return error("Não há lembranças guardadas.");
    if (input.todas) {
      const summary = stored.length === 1 ? `Esquecer: “${stored[0]!.content}”` : `Esquecer todas as ${stored.length} lembranças`;
      const action = await createPendingAction(ctx.userId, ctx.conversationId, "esquecer", { ids: stored.map((m) => m.id) }, summary, stored.length > 1 ? stored.map((m) => m.content) : undefined);
      return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
    }
    const wanted = input.lembranca ?? "";
    const exact = stored.filter((m) => memoryKey(m.content) === memoryKey(wanted));
    const found = exact.length ? exact : matchBySubject(stored, (m) => m.content, wanted);
    if (!found.length) return error("Nenhuma lembrança parecida.");
    if (found.length > 1) return json({ parecidas: found.slice(0, 5).map((m) => m.content), observacao: "Pergunte qual delas esquecer." });
    const summary = `Esquecer: “${found[0]!.content}”`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "esquecer", { ids: [found[0]!.id] }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
  },
});

const zFoods = z.array(z.string().trim().min(2).max(60)).max(10).optional();

const proporGostos = tool({
  name: "propor_gostos",
  description:
    "Propõe acrescentar ao perfil alimentar o que a pessoa disse: alimentos de que não gosta, favoritos, uma alergia ou intolerância nova ou o padrão alimentar. As sugestões de refeição passam a respeitar. Nunca remove alergias (isso só em Ajustes). Nada muda até ela confirmar.",
  schema: z.object({
    nao_gosta: zFoods,
    gosta: zFoods,
    alergias: z.array(z.enum(Object.keys(ALLERGEN_LABEL) as [Allergen, ...Allergen[]])).max(12).optional(),
    padrao: z.enum(Object.keys(DIET_LABEL) as [DietaryPattern, ...DietaryPattern[]]).optional(),
  }),
  async run(ctx, input) {
    const p = ctx.profile;
    const known = (items: string[], food: string) => items.some((i) => memoryKey(i) === memoryKey(food));
    const dislikes = (input.nao_gosta ?? []).filter((f) => !known(p.dislikes, f));
    const likes = (input.gosta ?? []).filter((f) => !known(p.likes, f));
    const allergies = (input.alergias ?? []).filter((a) => !p.allergies.includes(a));
    const diet = input.padrao && input.padrao !== p.dietaryPattern ? input.padrao : null;
    if (!dislikes.length && !likes.length && !allergies.length && !diet) return json({ jaGuardado: true });
    const parts = [
      ...(allergies.length ? [`alergia ou intolerância a ${allergies.map((a) => ALLERGEN_LABEL[a].toLowerCase()).join(", ")}`] : []),
      ...(diet ? [`padrão ${DIET_LABEL[diet].toLowerCase()}`] : []),
      ...(dislikes.length ? [`não gosta de ${dislikes.join(", ")}`] : []),
      ...(likes.length ? [`gosta de ${likes.join(", ")}`] : []),
    ];
    const summary = `Atualizar sua alimentação: ${parts.join("; ")}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "gostos", { likes, dislikes, allergies, diet }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação.`, action };
  },
});

export const ASSISTANT_TOOLS: AnyTool[] = [
  verAgenda,
  verTarefas,
  verTreino,
  sugerirRefeicoes,
  receitasComIngredientes,
  verReceita,
  verGeladeira,
  verResumoSemanal,
  verEvolucao,
  verHistoricoDeTreinos,
  verEvolucaoDoExercicio,
  verRecuperacao,
  verDiarioAlimentar,
  buscarExercicios,
  explicarExercicio,
  proporTarefa,
  proporCompromisso,
  proporRefeicao,
  proporCompras,
  proporGeladeira,
  proporDescanso,
  proporFicha,
  proporRotinaTreino,
  proporLembretes,
  proporLembranca,
  proporEsquecer,
  proporGostos,
];

const BY_NAME = new Map(ASSISTANT_TOOLS.map((t) => [t.name, t]));

/** JSON Schema de entrada de cada ferramenta (gerado a partir do Zod, sem a chave $schema). */
export function toolJsonSchema(t: AnyTool): Record<string, unknown> {
  const schema = z.toJSONSchema(t.schema, { io: "input" }) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}

/** Valida a entrada (o streaming de entrada pode chegar truncado) e executa a ferramenta. */
export async function runTool(ctx: ToolContext, name: string, rawInput: unknown): Promise<ToolOutcome> {
  const t = BY_NAME.get(name);
  if (!t) return error(`Ferramenta desconhecida: ${name}.`);
  const parsed = t.schema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return { content: JSON.stringify({ INVALID_INPUT: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`) }), isError: true };
  }
  // Uma vez por resposta: se a IA insistir na data, a pessoa decide no cartão.
  const date = name.startsWith("propor_") ? (parsed.data as { data?: unknown }).data : undefined;
  const wrong = ctx.saidDay && typeof date === "string" ? wrongDay(ctx.saidDay, date, ctx.today) : null;
  if (wrong) {
    ctx.saidDay = undefined;
    return error(wrong);
  }
  try {
    return await t.run(ctx, parsed.data as never);
  } catch (err) {
    console.error(`[assistente] falha na ferramenta ${name}`, safeErrorMessage(err));
    return error("Não foi possível consultar esses dados agora.");
  }
}
