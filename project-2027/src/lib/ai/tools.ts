import "server-only";
import { z } from "zod";
import { getAgendaRange, getOpenTasks, getRestDaysBetween, hasGoogleConnected, isGymDay, planForWeekday } from "@/lib/data/agenda";
import { getMealsBetween, getNutritionKit, getRecipe, getShoppingList, suggestForSlot, toRecipeLike } from "@/lib/data/nutrition";
import { getHydrationTotal, getReadiness, getSleepLogs, getUpcomingRestDays } from "@/lib/data/recovery";
import { bestCompetitionTotals, getCompetitions, getDiveScores, getGoals, getStandards, medalCounts } from "@/lib/data/sports";
import { getWeeklySummary } from "@/lib/data/summary";
import { getActiveSession, getLastPerformance, getPlansWithItems, getSessionsBetween, getStrengthBests } from "@/lib/data/training";
import { addDays, diffDays, formatDateBr, isValidDate, startOfWeek, weekdayLong, weekdayOf } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { EVENT_CATEGORIES, labelOf, TASK_CATEGORIES } from "@/lib/labels";
import { evaluateRecipe, pantryKeySet, safeSubstitutions } from "@/lib/nutrition/engine";
import { ALLERGEN_LABEL, type Allergen } from "@/lib/nutrition/ingredients";
import { getPantry } from "@/lib/data/nutrition";
import { daySchedule, MEAL_SLOTS, SLOT_LABEL, slotForNow } from "@/lib/nutrition/slots";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import { createPendingAction } from "./pending";
import type { ToolContext, ToolOutcome } from "./types";

/**
 * Ferramentas do assistente. As de leitura consultam os dados reais do atleta; as "propor_*"
 * apenas registram uma proposta que o atleta confirma (ou não) na tela.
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
const br = (date: string) => formatDateBr(date).slice(0, 5);

function restSet(rows: Array<{ date: string }>) {
  return new Set(rows.map((r) => r.date));
}

/* ------------------------------- Consultas -------------------------------- */

const verAgenda = tool({
  name: "ver_agenda",
  description:
    "Mostra a agenda do atleta entre duas datas (no máximo 14 dias): compromissos, academia (com a ficha prevista), refeições planejadas, horários de acordar e dormir, competições, descansos e tarefas com data. Use para responder sobre compromissos, para organizar o dia e antes de propor qualquer coisa com horário, evitando conflitos.",
  schema: z.object({
    inicio: zDate.describe("Primeiro dia (AAAA-MM-DD)."),
    fim: zDate.describe("Último dia (AAAA-MM-DD), até 13 dias depois do início."),
  }),
  async run(ctx, input) {
    if (input.fim < input.inicio) return error("A data final precisa ser igual ou posterior à inicial.");
    const end = diffDays(input.inicio, input.fim) > 13 ? addDays(input.inicio, 13) : input.fim;
    const google = await hasGoogleConnected(ctx.userId);
    const range = await getAgendaRange(ctx.userId, ctx.profile, input.inicio, end, { includeMeals: true, includeRoutine: true, includeGoogle: google });
    const dias = [...range.entries()].map(([date, day]) => ({
      data: date,
      dia: weekdayLong(weekdayOf(date)),
      academia: day.gymDay ? { horario: ctx.profile.gymTime, ficha: day.plan?.name ?? null, feito: day.sessionDone } : null,
      descanso: day.restDay ? day.restDay.type : null,
      itens: day.items.map((i) => ({ tipo: i.kind, titulo: i.title, inicio: i.start, fim: i.end, diaInteiro: i.allDay || undefined, feito: i.done || undefined, local: i.location || undefined })),
      tarefasSemHorario: day.untimedTasks.map((t) => t.title),
    }));
    return json({ dias, googleAgenda: google ? "incluída" : "não conectada" });
  },
});

const verTarefas = tool({
  name: "ver_tarefas",
  description: "Lista as tarefas abertas do atleta (atrasadas, de hoje, futuras e sem data), com prioridade (1 alta, 2 média, 3 baixa), categoria e horário. Use para responder sobre pendências e para organizar o dia.",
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
    "Mostra o treino de academia previsto para uma data: se é dia de academia, a ficha com exercícios, séries, repetições, carga-alvo e descanso, as cargas da última vez e se o treino já foi feito. Também informa descanso marcado. Use para 'qual é meu treino de hoje?' e perguntas sobre exercícios da ficha.",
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
      diaDeAcademia: gym,
      horario: gym ? ctx.profile.gymTime : null,
      duracaoMin: gym ? ctx.profile.gymDurationMin : null,
      descansoMarcado: rest ? { tipo: rest.type, notas: rest.notes } : null,
      proximoDiaDeAcademia: nextGym,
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
    "Sugere receitas do app para uma refeição, já filtradas pelas alergias e pelo padrão alimentar do atleta e ordenadas pelo que ele tem em casa. Sem 'refeicao', usa a refeição mais próxima do horário atual (considerando pré e pós-treino nos dias de academia). Use para 'o que posso comer agora?' e para planejar refeições.",
  schema: z.object({
    refeicao: zSlot.optional().describe("cafe_da_manha, lanche_manha, almoco, lanche_tarde, pre_treino, pos_treino, jantar ou ceia."),
    data: zDate.optional().describe("Data (AAAA-MM-DD). Padrão: hoje."),
    so_com_o_que_tenho: z.boolean().optional().describe("true para mostrar só receitas que dá para fazer com o que há em casa (falta no máximo 1 item)."),
    tempo_max_min: z.number().int().min(5).max(120).optional().describe("Tempo máximo de preparo em minutos."),
  }),
  async run(ctx, input) {
    const date = input.data ?? ctx.today;
    const rests = await getRestDaysBetween(ctx.userId, date, date);
    const gym = isGymDay(ctx.profile, date, restSet(rests));
    const schedule = daySchedule(ctx.profile.mealTimes, gym);
    const slot: MealSlot = input.refeicao ?? (date === ctx.today ? slotForNow(schedule, ctx.now.minutes) : (schedule[0]?.slot ?? "almoco"));
    const [kit, planned] = await Promise.all([getNutritionKit(ctx.userId, ctx.profile, ctx.today), getMealsBetween(ctx.userId, date, date)]);
    const list = suggestForSlot(kit, slot, { limit: 5, onlyWithPantry: input.so_com_o_que_tenho, maxPrepMinutes: input.tempo_max_min });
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
      diaDeAcademia: gym,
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
    "Encontra receitas do app que dá para preparar com uma lista de ingredientes informada pelo atleta (por exemplo, o que ele acabou de dizer que tem). Itens básicos como sal, óleo e água contam como disponíveis. Resultados já respeitam alergias e padrão alimentar. Para usar a geladeira cadastrada no app, use sugerir_refeicoes ou ver_geladeira.",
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
  description: "Mostra uma receita do app em detalhes: ingredientes (com o que falta em casa), modo de preparo passo a passo, substituições, dicas e alérgenos. Use quando o atleta quiser preparar uma receita sugerida.",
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
      permitidaParaOAtleta: e.allowed,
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
  description: "Lista o que o atleta cadastrou na geladeira, armário e freezer, e os itens pendentes da lista de compras.",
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
    "Resumo de uma semana (segunda a domingo) calculado com os registros do atleta: treinos feitos e planejados, séries, volume, esforço, sono, hidratação, prontidão, dias com dor, hábitos, tarefas, saltos, diário, mobilidade e descansos. Traz também a semana anterior no mesmo intervalo de dias, para comparar. Use para 'como foi minha evolução nesta semana?'.",
  schema: z.object({ semana: zDate.optional().describe("Qualquer dia da semana desejada (AAAA-MM-DD). Padrão: semana atual.") }),
  async run(ctx, input) {
    const day = input.semana && input.semana <= ctx.today ? input.semana : ctx.today;
    const current = await getWeeklySummary(ctx.userId, ctx.profile, day, ctx.today);
    const prevStart = addDays(startOfWeek(day), -7);
    const prevCutoff = current.complete ? addDays(prevStart, 6) : addDays(prevStart, Math.max(0, current.elapsedDays - 1));
    const previous = await getWeeklySummary(ctx.userId, ctx.profile, prevStart, prevCutoff);
    return json({
      semanaAtual: current,
      semanaAnterior: previous,
      observacao: current.complete ? "Semana completa comparada com a semana anterior completa." : `Semana em andamento (${current.elapsedDays} de 7 dias), comparada com os mesmos dias da semana anterior.`,
      unidades: "sleepAvgMin em minutos; hydrationAvgMl em ml; volumeKg em kg; readinessAvg de 0 a 100; avgEffort de 1 a 10.",
    });
  },
});

const verEvolucao = tool({
  name: "ver_evolucao_esportiva",
  description:
    "Visão geral da evolução esportiva: próximas competições, medalhas, metas 2027 com progresso, índices cadastrados e quanto falta para cada um, saltos dos últimos 30 dias e melhores marcas de força. Use para perguntas sobre metas, índices, competições e progresso.",
  schema: z.object({}),
  async run(ctx) {
    const since = addDays(ctx.today, -29);
    const [competitions, goals, standards, dives, strength] = await Promise.all([
      getCompetitions(ctx.userId),
      getGoals(ctx.userId),
      getStandards(ctx.userId),
      getDiveScores(ctx.userId, since, ctx.today),
      getStrengthBests(ctx.userId),
    ]);
    const upcoming = competitions
      .filter((c) => c.startDate >= ctx.today && c.status !== "concluida" && c.status !== "cancelada")
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .slice(0, 3);
    const best = dives.reduce<(typeof dives)[number] | null>((b, d) => (!b || d.totalScore > b.totalScore ? d : b), null);
    return json({
      medalhas: medalCounts(competitions),
      proximasCompeticoes: upcoming.map((c) => ({ nome: c.name, data: c.startDate, emDias: diffDays(ctx.today, c.startDate), nivel: c.level, local: c.location })),
      ultimosResultados: competitions
        .filter((c) => c.startDate < ctx.today && c.results.length > 0)
        .slice(0, 3)
        .map((c) => ({ competicao: c.name, data: c.startDate, resultados: c.results.map((r) => ({ prova: DIVE_EVENT_LABEL[r.event] ?? r.event, colocacao: r.placement, nota: r.totalScore, medalha: r.medal })) })),
      metasAtivas: goals.filter((g) => g.status === "ativa").map((g) => ({ meta: g.title, atual: g.currentValue, alvo: g.targetValue, unidade: g.unit, prazo: g.targetDate })),
      metasConcluidas: goals.filter((g) => g.status === "concluida").length,
      indices: standards.map((s) => {
        const pool = s.validFrom ? competitions.filter((c) => c.startDate >= (s.validFrom as string)) : competitions;
        const b = bestCompetitionTotals(pool).get(s.event);
        return { competicao: s.competition, prova: DIVE_EVENT_LABEL[s.event] ?? s.event, exigido: s.requiredScore, melhorNota: b?.total ?? null, falta: b ? Math.max(0, Math.round((s.requiredScore - b.total) * 100) / 100) : null, prazo: s.deadline };
      }),
      saltos30dias: { registros: dives.length, melhor: best ? { codigo: best.diveCode, nota: best.totalScore, prova: DIVE_EVENT_LABEL[best.event] ?? best.event, data: best.date } : null },
      forca: strength.slice(0, 8).map((s) => ({ exercicio: s.name, melhorCargaKg: s.bestLoad, reps: s.reps, data: s.date })),
    });
  },
});

const verRecuperacao = tool({
  name: "ver_recuperacao",
  description: "Prontidão de hoje (check-in e sono), sono das últimas 7 noites, água de hoje em relação à meta e descansos planejados para os próximos dias. Use para perguntas sobre cansaço, sono, recuperação e se vale treinar pesado hoje.",
  schema: z.object({}),
  async run(ctx) {
    const [{ readiness, hasCheckin, hasSleep }, sleeps, water, rests] = await Promise.all([
      getReadiness(ctx.userId, ctx.today),
      getSleepLogs(ctx.userId, addDays(ctx.today, -6), ctx.today),
      getHydrationTotal(ctx.userId, ctx.today),
      getUpcomingRestDays(ctx.userId, ctx.today, addDays(ctx.today, 7)),
    ]);
    return json({
      prontidao: { nota: readiness.score, nivel: readiness.level, dor: readiness.painFlag, recomendacoes: readiness.recommendations, temCheckinHoje: hasCheckin, temSonoHoje: hasSleep },
      sono7noites: sleeps.map((s) => ({ data: s.date, dormiu: s.bedtime, acordou: s.wakeTime, minutos: s.durationMin, qualidade: s.quality })),
      aguaHojeMl: water,
      metaAguaMl: ctx.profile.hydrationGoalMl,
      descansosPlanejados: rests.map((r) => ({ data: r.date, tipo: r.type })),
    });
  },
});

/* -------------------------------- Propostas ------------------------------- */

const proporTarefa = tool({
  name: "propor_tarefa",
  description: "Propõe criar uma tarefa. Não cria nada: o atleta vê um cartão e confirma. Use quando ele pedir para lembrar ou anotar algo, ou ao organizar o dia (uma chamada por tarefa).",
  schema: z.object({
    titulo: z.string().min(2).max(160),
    data: zDate.optional().describe("Data (AAAA-MM-DD), se houver."),
    hora: zTime.optional().describe("Horário (HH:MM), se houver."),
    prioridade: z.number().int().min(1).max(3).optional().describe("1 alta, 2 média (padrão), 3 baixa."),
    categoria: z.enum(TASK_CATEGORIES.map((c) => c.value) as [string, ...string[]]).optional(),
    observacoes: z.string().max(500).optional(),
  }),
  async run(ctx, input) {
    if (input.data && input.data < ctx.today) return error("A data já passou. Confirme a data com o atleta.");
    const summary = `Criar tarefa “${input.titulo}”${input.data ? ` para ${br(input.data)}` : ""}${input.data && input.hora ? ` às ${input.hora}` : ""}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "tarefa", {
      title: input.titulo,
      dueDate: input.data ?? null,
      dueTime: input.data ? (input.hora ?? null) : null,
      priority: input.prioridade ?? 2,
      category: input.categoria ?? "pessoal",
      notes: input.observacoes ?? null,
    }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação do atleta.`, action };
  },
});

const proporCompromisso = tool({
  name: "propor_compromisso",
  description: "Propõe adicionar um compromisso à agenda (consulta, aula, viagem, competição etc.). Não cria nada até o atleta confirmar. Verifique conflitos com ver_agenda antes.",
  schema: z.object({
    titulo: z.string().min(2).max(120),
    data: zDate,
    inicio: zTime.optional(),
    fim: zTime.optional(),
    categoria: z.enum(EVENT_CATEGORIES.map((c) => c.value) as [string, ...string[]]).optional(),
    local: z.string().max(160).optional(),
    observacoes: z.string().max(500).optional(),
  }),
  async run(ctx, input) {
    if (input.data < ctx.today) return error("A data já passou. Confirme a data com o atleta.");
    if (input.inicio && input.fim && input.fim <= input.inicio) return error("O horário de fim precisa ser depois do início.");
    const summary = `Adicionar “${input.titulo}” em ${br(input.data)}${input.inicio ? `, ${input.inicio}${input.fim ? `–${input.fim}` : ""}` : " (dia inteiro)"}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "compromisso", {
      title: input.titulo,
      date: input.data,
      startTime: input.inicio ?? null,
      endTime: input.inicio ? (input.fim ?? null) : null,
      category: input.categoria ?? "pessoal",
      location: input.local ?? null,
      notes: input.observacoes ?? null,
    }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação do atleta.`, action };
  },
});

const proporRefeicao = tool({
  name: "propor_refeicao",
  description: "Propõe planejar uma refeição em uma data, de preferência com uma receita do app (receita_id). Receitas com alérgenos do atleta são recusadas. Não grava nada até o atleta confirmar.",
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
      if (!e.allowed) return error(`Receita bloqueada para o atleta: ${e.blockedReasons.join("; ")}.`);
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
    return { content: `Proposta registrada (${summary}). Aguardando confirmação do atleta.`, action };
  },
});

const proporCompras = tool({
  name: "propor_lista_de_compras",
  description: "Propõe adicionar itens à lista de compras (por exemplo, o que falta para uma receita). Não altera nada até o atleta confirmar.",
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
    return { content: `Proposta registrada (${summary}: ${names.join(", ")}). Aguardando confirmação do atleta.`, action };
  },
});

const proporGeladeira = tool({
  name: "propor_itens_geladeira",
  description: "Propõe cadastrar itens que o atleta disse ter em casa (geladeira, armário ou freezer), para melhorar as sugestões. Não altera nada até ele confirmar.",
  schema: z.object({ itens: z.array(z.string().min(1).max(60)).min(1).max(30) }),
  async run(ctx, input) {
    const summary = `Cadastrar ${input.itens.length} ${input.itens.length === 1 ? "item" : "itens"} em casa`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "geladeira", { items: input.itens }, summary, input.itens);
    return { content: `Proposta registrada (${summary}: ${input.itens.join(", ")}). Aguardando confirmação do atleta.`, action };
  },
});

const proporDescanso = tool({
  name: "propor_descanso",
  description: "Propõe marcar um dia de descanso (total ou ativo). Em dias de academia, isso tira o treino da agenda. Não altera nada até o atleta confirmar. Útil quando ele relata dor, cansaço extremo ou um compromisso que impede o treino.",
  schema: z.object({
    data: zDate,
    tipo: z.enum(["total", "ativo"]),
    observacoes: z.string().max(300).optional(),
  }),
  async run(ctx, input) {
    if (input.data < ctx.today) return error("A data já passou.");
    const summary = `Marcar descanso ${input.tipo} em ${br(input.data)}`;
    const action = await createPendingAction(ctx.userId, ctx.conversationId, "descanso", { date: input.data, type: input.tipo, notes: input.observacoes ?? null }, summary);
    return { content: `Proposta registrada (${summary}). Aguardando confirmação do atleta.`, action };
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
  verRecuperacao,
  proporTarefa,
  proporCompromisso,
  proporRefeicao,
  proporCompras,
  proporGeladeira,
  proporDescanso,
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
  try {
    return await t.run(ctx, parsed.data as never);
  } catch (err) {
    console.error(`[assistente] falha na ferramenta ${name}`, err);
    return error("Não foi possível consultar esses dados agora.");
  }
}
