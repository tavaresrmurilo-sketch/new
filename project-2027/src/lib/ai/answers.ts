import "server-only";
import { addDays, capitalize, diffDays, formatDateLong, formatDayMonth, formatDuration, minutesToTime, relativeDayLabel, timeToMinutes, weekdayLong, weekdayOf } from "@/lib/dates";
import { expandEvents, getEventsBetween } from "@/lib/data/agenda";
import { getHabitsWithLogs } from "@/lib/data/habits";
import { getNutritionKit } from "@/lib/data/nutrition";
import { firstDay } from "@/lib/data/reports";
import { getPeriodSummary } from "@/lib/data/summary";
import { getExerciseOptions, getHistory, getLastPerformance, getLoggedExercises, getPlansWithItems, getRecentSessions, getStrengthBests, type HistorySession } from "@/lib/data/training";
import type { AssistantActionView, MealSlot } from "@/lib/db/schema";
import { isEnabled } from "@/lib/flags";
import { bodyOf } from "@/lib/health-numbers";
import { helpArticle } from "@/lib/help/content";
import { evaluateRecipe } from "@/lib/nutrition/engine";
import { formatNutrient, searchFoods, type Food } from "@/lib/nutrition/foods";
import { ALLERGEN_LABEL, detectAllergensInText, DIET_LABEL, isDietCompatible, normalizeText, resolveIngredientKey, type Allergen, type DietaryPattern } from "@/lib/nutrition/ingredients";
import { SLOT_LABEL } from "@/lib/nutrition/slots";
import { ageGroupOf, GOAL_LABEL, isMinorOrUnknown, LEVEL_LABEL, placePhrase, sleepRange } from "@/lib/profile-options";
import { PREMIUM_PRICE_LABEL } from "@/lib/plans";
import { plural } from "@/lib/plural";
import { monthPeriod } from "@/lib/reports";
import { formatSeconds } from "@/lib/training/completion";
import { EXERCISE_LIBRARY, MUSCLE_GROUP_LABEL, type MuscleGroup } from "@/lib/training/exercise-library";
import { bestExerciseMatch } from "@/lib/training/exercise-search";
import { matchBySubject } from "./memory-match";
import type { PastSpan } from "./past-span";
import { safeText } from "./recall";
import { findTerm } from "./terms";
import { runTool } from "./tools";
import type { ToolContext } from "./types";
import { isFood, type DayPart, type ExerciseFocus, type GuidanceTopic, type ProfileTopic, type ScreenKey } from "./understand";

/**
 * Respostas do modo básico: consultam as mesmas ferramentas do modo com IA (ou os mesmos dados do
 * app) e montam o texto com regras fixas. Nenhuma delas grava nada.
 */

type AgendaItemOut = { tipo: string; titulo: string; inicio: string | null; fim: string | null; diaInteiro?: boolean; feito?: boolean; local?: string };
type AgendaDayOut = { data: string; dia: string; treino: { horario: string; ficha: string | null; feito: boolean } | null; descanso: string | null; itens: AgendaItemOut[]; tarefasSemHorario: string[] };
type TaskOut = { titulo: string; data: string | null; hora: string | null; atrasada: boolean; prioridade: number; categoria: string };
type WorkoutOut = {
  data: string;
  diaDeTreino: boolean;
  horario: string | null;
  duracaoMin: number | null;
  descansoMarcado: { tipo: string; notas: string | null } | null;
  proximoDiaDeTreino: string | null;
  jaTreinou: boolean;
  sessaoEmAndamento?: boolean;
  ficha: { nome: string; orientacoes?: string; exercicios: Array<{ nome: string; series: number; repeticoes: string; cargaAlvoKg?: number; descansoSeg: number; ultimaVez?: { cargaKg: number | null; reps: number | null; data: string } }> } | null;
  fichasAtivas: string[];
};
type MealOut = {
  refeicao: string;
  horario?: string;
  diaDeTreino: boolean;
  orientacao?: string;
  jaPlanejadoParaEssaRefeicao: Array<{ titulo: string; status: string }>;
  sugestoes: Array<{ receita_id: string; titulo: string; preparoMin: number; temTudoEmCasa: boolean; faltando: string[]; avisos?: string[] }>;
  itensEmCasa: number;
};
type RecipesOut = { receitas: Array<{ receita_id: string; titulo: string; preparoMin: number; refeicoes: string[]; faltando: string[] }> };
export type RecipeOut = {
  titulo: string;
  permitidaParaAPessoa: boolean;
  motivosDoBloqueio?: string[];
  preparoMin: number;
  porcoes: number;
  ingredientes: Array<{ nome: string; quantidade: string | null; opcional?: boolean; falta?: boolean }>;
  passos: string[];
  dicas?: string;
  link: string;
};
type PantryOut = { emCasa: Array<{ nome: string; vence?: string }>; listaDeCompras: Array<{ nome: string; quantidade?: string }> };
type DiaryOut = { dias: Array<{ data: string; refeicoes: Array<{ refeicao: string; itens: Array<{ alimento: string; porcao?: string }> }>; totaisAproximados?: { kcal: number; proteinaG: number } }> };
type Summary = {
  elapsedDays: number;
  complete: boolean;
  sessionsDone: number;
  sessionsPlanned: number;
  setsDone: number;
  volumeKg: number;
  avgEffort: number | null;
  sleepAvgMin: number | null;
  nightsLogged: number;
  nightsInRange: number;
  hydrationAvgMl: number | null;
  hydrationDaysOnGoal: number;
  hydrationDaysLogged: number;
  readinessAvg: number | null;
  painDays: number;
  habitsDone: number;
  habitsTarget: number;
  tasksCompleted: number;
  journalEntries: number;
  mobilityMinutes: number;
  restDays: number;
};
type WeeklyOut = { semanaAtual: Summary; semanaAnterior: Summary };
type RecoveryOut = {
  prontidao: { nota: number | null; nivel: string; dor: boolean; recomendacoes: string[]; temCheckinHoje: boolean; temSonoHoje: boolean };
  sono7noites: Array<{ data: string; dormiu: string; acordou: string; minutos: number; qualidade: number | null }>;
  aguaHojeMl: number;
  metaAguaMl: number;
  sonoRecomendado?: string;
  descansosPlanejados: Array<{ data: string; tipo: string }>;
};
type ProgressOut = {
  semanas: Array<{ inicio: string; treinos: number; planejados: number; habitosPct: number | null; diasNaMetaDeAguaPct: number | null }>;
  semanasSeguidasComTreino: number;
  semanasAtivas: string;
  metasAtivas: Array<{ meta: string; atual: number | null; alvo: number | null; unidade: string | null; prazo: string | null }>;
  metasConcluidas: number;
  marcasPessoais: Array<{ marca: string; valor: number; unidade: string; data: string }>;
  forca: Array<{ exercicio: string; melhorCargaKg: number; reps: number; data: string }>;
};
type ExplainOut = {
  encontrado: boolean;
  parecidos?: string[];
  nome?: string;
  grupo?: string;
  equipamento?: string;
  comoFazer?: string;
  seguranca?: string;
  beneficio?: string;
  possivelComSeusEquipamentos?: boolean;
  faltando?: string[];
  alternativas?: string[];
  demonstracaoAnimadaNoApp?: string;
  outrosParecidos?: string[];
};

/* --------------------------------- Apoio --------------------------------- */

export const br = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
export const fmt = (n: number, digits = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
export const hours = (min: number) => formatDuration(Math.round(min));
export const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} e ${items.at(-1)}` : (items[0] ?? ""));

/** "hoje", "amanhã", "ontem", "sexta-feira (11/12)" ou "18/12". */
export function when(date: string, today: string): string {
  const diff = diffDays(today, date);
  if (diff >= -1 && diff <= 1) return relativeDayLabel(date, today).toLowerCase();
  return diff > 1 && diff < 7 ? `${relativeDayLabel(date, today).toLowerCase()} (${br(date)})` : br(date);
}

/** Consulta uma ferramenta e lê o resultado; `error` traz o motivo quando não deu certo. */
export async function call<T>(ctx: ToolContext, name: string, input: Record<string, unknown> = {}): Promise<{ data: T | null; action?: AssistantActionView; error?: string }> {
  const outcome = await runTool(ctx, name, input);
  if (outcome.isError) return { data: null, error: outcome.content };
  try {
    return { data: JSON.parse(outcome.content) as T, action: outcome.action };
  } catch {
    return { data: null, action: outcome.action };
  }
}

/* --------------------------------- Treino --------------------------------- */

export async function workout(ctx: ToolContext, date: string): Promise<string> {
  const r = await call<WorkoutOut>(ctx, "ver_treino_do_dia", { data: date });
  const w = r.data;
  if (!w) return r.error ?? "Não consegui consultar o treino agora.";
  const label = when(date, ctx.today);
  if (w.descansoMarcado) {
    return `${capitalize(label)} está marcado como **descanso ${w.descansoMarcado.tipo}**${w.descansoMarcado.notas ? ` (${w.descansoMarcado.notas})` : ""}.${w.proximoDiaDeTreino ? `\n\nPróximo treino: **${when(w.proximoDiaDeTreino, ctx.today)}**.` : ""}`;
  }
  if (!w.diaDeTreino) {
    return `${capitalize(label)} não é dia de treino.${w.proximoDiaDeTreino ? ` O próximo treino é **${when(w.proximoDiaDeTreino, ctx.today)}**, às ${ctx.profile.gymTime}.` : ""}`;
  }
  if (w.jaTreinou) return `Treino de ${label} **já registrado**. Boa! Veja os detalhes no [histórico](/treino/historico). Agora é hora de recuperar: refeição pós-treino, água e sono.`;
  if (!w.ficha) {
    return `${capitalize(label)} é dia de treino (${w.horario}), mas nenhuma ficha ativa está marcada para este dia da semana.${w.fichasAtivas.length ? ` Fichas ativas: ${w.fichasAtivas.join(", ")}.` : ""} Ajuste em [Fichas](/treino/fichas).`;
  }
  const lines = [`**${w.ficha.nome}** · ${label} às ${w.horario} · cerca de ${w.duracaoMin} min${w.sessaoEmAndamento ? " · **sessão em andamento**" : ""}`];
  if (w.ficha.orientacoes) lines.push(w.ficha.orientacoes);
  lines.push("");
  w.ficha.exercicios.forEach((e, i) => {
    const target = e.cargaAlvoKg ? ` · alvo ${fmt(e.cargaAlvoKg, 1)} kg` : "";
    const last = e.ultimaVez && e.ultimaVez.cargaKg !== null ? ` · última: ${fmt(e.ultimaVez.cargaKg, 1)} kg × ${e.ultimaVez.reps ?? "?"}` : "";
    lines.push(`${i + 1}. **${e.nome}** · ${e.series} × ${e.repeticoes}${target}${last} · descanso ${e.descansoSeg}s`);
  });
  lines.push("", `Aqueça antes e priorize a técnica${isMinorOrUnknown(ctx.age) ? ", com a orientação de um professor" : " e aumente a carga aos poucos"}. Sentiu dor? Pare o exercício. ${date === ctx.today ? "[Começar o treino](/treino)" : ""}`.trim());
  return lines.join("\n");
}

/** "terminei o treino": confirma o registro ou mostra o que falta para ele contar. */
export async function justTrained(ctx: ToolContext): Promise<string> {
  const { data } = await call<WorkoutOut>(ctx, "ver_treino_do_dia", { data: ctx.today });
  const after = "Agora é recuperar: refeição, água e descanso. Quer ideias? Pergunte **o que comer depois do treino?**";
  if (data?.jaTreinou) return `Boa! O treino de hoje **já está registrado**, com os detalhes no [histórico](/treino/historico). ${after}`;
  if (data?.sessaoEmAndamento) return `Boa! Falta só fechar: abra [Treino](/treino), confira as séries e toque em **Concluir** para ele contar na sua evolução. ${after}`;
  return `Boa! Esse treino ainda não está registrado aqui. Para ele contar na sua evolução, abra [Treino](/treino), marque as séries que você fez e toque em **Concluir**. ${after}`;
}

/** `group`: "quando treino pernas?" pula os treinos sem esse músculo. */
export async function nextWorkout(ctx: ToolContext, group: MuscleGroup | null): Promise<string> {
  const muscle = group && MUSCLE_GROUP_LABEL[group].toLowerCase();
  if (!ctx.profile.gymDays.length) return "Você ainda não definiu dias de treino. Escolha em [Ajustes › Rotina](/ajustes#rotina) ou diga, por exemplo: **quero treinar segunda, quarta e sexta às 7h**.";
  for (let i = 0; i <= 13; i++) {
    const date = addDays(ctx.today, i);
    if (!ctx.profile.gymDays.includes(weekdayOf(date))) continue;
    const r = await call<WorkoutOut>(ctx, "ver_treino_do_dia", { data: date });
    if (!r.data) return r.error ?? "Não consegui consultar o treino agora.";
    // O de hoje deixa de ser o próximo depois de feito ou quando o dia virou descanso.
    if (r.data.jaTreinou || !r.data.diaDeTreino) continue;
    if (group && !r.data.ficha?.exercicios.some((e) => bestExerciseMatch(EXERCISE_LIBRARY, e.nome)?.muscleGroup === group)) continue;
    return [
      `Seu próximo treino${muscle ? ` com **${muscle}**` : ""} é **${when(date, ctx.today)} às ${r.data.horario}**${r.data.ficha ? `: **${r.data.ficha.nome}**, cerca de ${r.data.duracaoMin} min` : ""}.`,
      `\nDias de treino: ${list(ctx.profile.gymDays.map((d) => weekdayLong(d)))}. Para mudar, veja [Ajustes › Rotina](/ajustes#rotina).`,
    ].join("\n");
  }
  if (muscle) return `Nenhum treino das próximas duas semanas tem exercício de **${muscle}**. Você pode incluir em [Treino › Fichas](/treino/fichas).`;
  return "Não há treino marcado para as próximas duas semanas. Veja a [Agenda](/agenda).";
}

function setsText(sets: HistorySession["exercises"][number]["sets"]): string {
  const text = (s: (typeof sets)[number]) => (s.durationSec && !s.reps ? formatSeconds(s.durationSec) : `${s.reps ?? "?"} rep.${s.loadKg ? ` com ${fmt(s.loadKg, 1)} kg` : ""}`);
  const first = text(sets[0]!);
  return sets.every((s) => text(s) === first) ? `${plural(sets.length, "série", "séries")} de ${first}` : sets.map(text).join(" · ");
}

export async function lastWorkout(ctx: ToolContext, date: string | null): Promise<string> {
  const target = date ?? (await getRecentSessions(ctx.userId, 1))[0]?.date;
  if (!target) return "Ainda não há treinos registrados. Quando você terminar o primeiro, ele aparece aqui e no [histórico](/treino/historico).";
  const session = (await getHistory(ctx.userId, target, target)).at(-1);
  if (!session) return `Não há treino registrado ${date === ctx.today ? "hoje" : `em ${br(target)}`}. Veja todos no [histórico](/treino/historico).`;
  const lines = [`**${session.planName ?? "Treino livre"}** · ${when(target, ctx.today)}${session.durationSec ? ` · ${hours(session.durationSec / 60)}` : ""}${session.perceivedEffort ? ` · esforço ${session.perceivedEffort}/10` : ""}`, ""];
  for (const e of session.exercises.slice(0, 12)) lines.push(`- **${e.name}:** ${setsText(e.sets)}`);
  if (!session.exercises.length) lines.push("Nenhuma série foi marcada nesse treino.");
  lines.push("", "Todos os treinos estão no [histórico](/treino/historico).");
  return lines.join("\n");
}

export async function exerciseLoad(ctx: ToolContext, name: string): Promise<string> {
  const [pool, logged, plans] = await Promise.all([getExerciseOptions(ctx.userId), getLoggedExercises(ctx.userId), getPlansWithItems(ctx.userId, true)]);
  const done = new Set(logged.map((e) => e.id));
  const goals = new Map(plans.flatMap((p) => p.items.map((item) => [item.exercise.id, { plan: p.name, item }] as const)));
  const planned = bestExerciseMatch(pool.filter((e) => goals.has(e.id)), name);
  const goal = planned && goals.get(planned.id);
  const target = goal ? `- **Na ficha ${goal.plan}:** ${goal.item.sets} × ${goal.item.reps}${goal.item.targetLoadKg ? `, alvo ${fmt(goal.item.targetLoadKg, 1)} kg` : ""}, descanso de ${goal.item.restSeconds} s` : null;
  const match = bestExerciseMatch(pool.filter((e) => done.has(e.id)), name);
  if (!match) {
    if (planned && target) return [`**${planned.name}**`, "", target, "", "Ainda não há séries registradas. Comece com uma carga que permita completar todas as repetições com boa técnica e marque no [treino](/treino): na próxima vez eu mostro a última."].join("\n");
    const known = bestExerciseMatch(pool, name);
    return `Ainda não há séries registradas ${known ? `de **${known.name}**` : `desse exercício`}. Marque a carga durante o [treino](/treino) e eu passo a acompanhar.`;
  }
  const [last, bests] = await Promise.all([getLastPerformance(ctx.userId, [match.id]), getStrengthBests(ctx.userId)]);
  const l = last.get(match.id);
  const best = bests.find((b) => b.exerciseId === match.id);
  const lines = [`**${match.name}**`, ""];
  if (target && planned?.id === match.id) lines.push(target);
  if (l) lines.push(`- **Última vez:** ${l.loadKg ? `${fmt(l.loadKg, 1)} kg` : "sem carga"}${l.reps ? ` × ${l.reps}` : ""} (${when(l.date, ctx.today)})`);
  if (best) lines.push(`- **Melhor marca:** ${fmt(best.bestLoad, 1)} kg × ${best.reps} (${br(best.date)})`);
  lines.push("", `Veja o gráfico em [Treino › Evolução](/treino/evolucao?e=${match.id}). ${isMinorOrUnknown(ctx.age) ? "Aumentar peso não é meta: a técnica vem primeiro." : "Aumente a carga só quando completar todas as repetições com boa técnica."}`);
  return lines.join("\n");
}

/** Explica o exercício; null quando ele não existe na biblioteca nem entre os da pessoa. */
export async function explainExercise(ctx: ToolContext, name: string, focus: ExerciseFocus): Promise<string | null> {
  const r = await call<ExplainOut>(ctx, "explicar_exercicio", { exercicio: name.slice(0, 80) });
  const d = r.data;
  if (!d?.encontrado || !d.nome) return null;
  const lines = [`**${d.nome}** · ${d.grupo} · ${d.equipamento}`, ""];
  const others = (d.outrosParecidos ?? []).filter((n) => !d.alternativas?.includes(n));
  const missing = d.possivelComSeusEquipamentos === false && d.faltando?.length ? `Pelos equipamentos informados, falta: ${d.faltando.join(", ").toLowerCase()}.` : null;
  if (focus === "serve") {
    lines.push(d.beneficio ? `**Benefício:** ${d.beneficio}` : `Trabalha principalmente: ${d.grupo?.toLowerCase()}.`, "", "Quer ver como fazer? Pergunte **como faz?**");
    return lines.join("\n");
  }
  if (focus === "alternativas") {
    if (missing) lines.push(missing, "");
    if (d.alternativas?.length) lines.push("**Alternativas parecidas com o que você tem:**", "", ...d.alternativas.map((n, i) => `${i + 1}. **${n}** · trabalha a mesma região`));
    else lines.push(others.length ? `Não achei uma alternativa com os seus equipamentos. Variações parecidas na biblioteca: ${others.join(", ")}.` : "Não achei outro exercício parecido na biblioteca.");
    lines.push("", "Diga o número para eu explicar, ou veja todos em [Treino › Exercícios](/treino/exercicios).");
    return lines.join("\n");
  }
  if (focus === "seguranca") {
    lines.push(d.seguranca ? `**Cuidados:** ${d.seguranca}` : "Comece com pouca carga e movimento controlado.", "", "Dor (diferente de cansaço muscular) é sinal para parar.");
    return lines.join("\n");
  }
  if (d.comoFazer) lines.push(`**Como fazer:** ${d.comoFazer}`);
  if (d.seguranca) lines.push(`**Cuidados:** ${d.seguranca}`);
  if (d.beneficio) lines.push(`**Benefício:** ${d.beneficio}`);
  if (missing) lines.push("", missing);
  if (d.alternativas?.length) lines.push("", `**Alternativas possíveis com o que você tem:** ${d.alternativas.join(", ")}.`);
  if (others.length) lines.push(`Outras variações na biblioteca: ${others.join(", ")}.`);
  lines.push("", `${d.demonstracaoAnimadaNoApp ? "Veja a demonstração animada" : "Veja a biblioteca completa"} em [Treino › Exercícios](/treino/exercicios). Dor (diferente de cansaço muscular) é sinal para parar.`);
  return lines.join("\n");
}

/** Exercícios da biblioteca para um grupo muscular, só os que dá para fazer com o que a pessoa tem. */
export async function exercisesFor(ctx: ToolContext, group: MuscleGroup): Promise<string> {
  type Out = { exercicios: Array<{ nome: string; equipamento: string }> };
  let r = await call<Out>(ctx, "buscar_exercicios", { grupo: group, so_possiveis: true });
  const possible = Boolean(r.data?.exercicios.length);
  if (!possible) r = await call<Out>(ctx, "buscar_exercicios", { grupo: group });
  const items = r.data?.exercicios.slice(0, 6) ?? [];
  if (!items.length) return r.error ?? "Não encontrei exercícios para isso. Veja todos em [Treino › Exercícios](/treino/exercicios).";
  return [
    `Exercícios de **${group === "core" ? "abdômen e lombar" : MUSCLE_GROUP_LABEL[group].toLowerCase()}** da biblioteca${possible ? " que dá para fazer com os seus equipamentos" : ""}:`,
    "",
    ...items.map((e, i) => `${i + 1}. **${e.nome}** · ${e.equipamento.toLowerCase()}`),
    "",
    "Diga o número para eu explicar como fazer. Para colocar na ficha, abra [Treino › Fichas](/treino/fichas). Comece leve e pare se sentir dor.",
  ].join("\n");
}

/** A pessoa não vai (ou não quer) treinar: opções sem cobrança, sem mudar nada sozinho. */
export function skipWorkout(ctx: ToolContext, date: string, mood: boolean): string {
  const day = when(date, ctx.today);
  if (!ctx.profile.gymDays.includes(weekdayOf(date))) return `Tudo bem: ${day} não é dia de treino mesmo. Descansar também faz parte da evolução.`;
  const next = Array.from({ length: 7 }, (_, i) => addDays(date, i + 1)).find((d) => !ctx.profile.gymDays.includes(weekdayOf(d)));
  return [
    mood ? "Tem dia que é assim, e tudo bem. Algumas opções:" : "Tudo bem, um treino a menos não apaga o seu progresso. Algumas opções:",
    "",
    ...(mood ? ["- **Fazer uma versão curta:** só os dois primeiros exercícios, com carga leve. Começar costuma ser a parte difícil.", "- **Trocar por algo leve:** caminhada de 15 a 20 minutos ou [mobilidade](/recuperacao/mobilidade)."] : []),
    ...(next ? [`- **Fazer em outro dia:** diga **agendar treino ${when(next, ctx.today).replace(/ \(.+\)$/, "")} às ${ctx.profile.gymTime}**.`] : []),
    `- **Marcar descanso ${day}:** responda **sim** e eu preparo. O treino sai da agenda desse dia.`,
  ].join("\n");
}

/* --------------------------------- Agenda --------------------------------- */

function itemLine(i: AgendaItemOut): string {
  const time = i.diaInteiro || !i.inicio ? "Dia todo" : `${i.inicio}${i.fim ? `–${i.fim}` : ""}`;
  return `- **${time}** · ${i.titulo}${i.local ? ` (${i.local})` : ""}${i.feito ? " ✓" : ""}`;
}

const PART: Record<DayPart, { label: string; from: number; to: number }> = {
  manha: { label: "de manhã", from: 0, to: 12 * 60 },
  tarde: { label: "à tarde", from: 12 * 60, to: 18 * 60 },
  noite: { label: "à noite", from: 18 * 60, to: 24 * 60 },
};

function insidePart(i: AgendaItemOut, part: DayPart): boolean {
  if (i.diaInteiro || !i.inicio) return true;
  const start = timeToMinutes(i.inicio);
  const end = i.fim ? timeToMinutes(i.fim) : start + 1;
  return start < PART[part].to && end > PART[part].from;
}

/** Resposta direta para "estou livre?": o que ocupa o dia ou o período, sem contar a rotina de refeições. */
function freeLine(ctx: ToolContext, day: AgendaDayOut, part: DayPart | null): string {
  const label = `${when(day.data, ctx.today).replace(/ \(.+\)$/, "")}${part ? ` ${PART[part].label}` : ""}`;
  const busy = day.itens.filter((i) => ["evento", "google", "treino", "tarefa"].includes(i.tipo) && !i.feito && (!part || insidePart(i, part)));
  if (!busy.length) return `Sim, você está livre ${label}: não há compromisso nem treino marcado.`;
  const names = busy.map((i) => `**${i.titulo}**${i.inicio && !i.diaInteiro ? ` (${i.inicio}${i.fim ? ` às ${i.fim}` : ""})` : ""}`);
  return `${capitalize(label)} você tem ${list(names)}. Fora isso, está livre.`;
}

export async function agenda(ctx: ToolContext, { start, days, part, free }: { start: string; days: number; part: DayPart | null; free: boolean }): Promise<string> {
  const several = days > 1;
  const r = await call<{ dias: AgendaDayOut[] }>(ctx, "ver_agenda", { inicio: start, fim: addDays(start, days - 1) });
  if (!r.data) return r.error ?? "Não consegui consultar a agenda agora.";
  if (free && !several && r.data.dias[0]) return `${freeLine(ctx, r.data.dias[0], part)}\n\nVeja o dia todo na [Agenda](/agenda).`;
  const lines: string[] = [];
  for (const day of r.data.dias) {
    const all = part ? day.itens.filter((i) => insidePart(i, part)) : day.itens;
    // Na visão de vários dias, mostra só compromissos, treinos e tarefas (sem a rotina fixa).
    const items = all.filter((i) => (several ? !["refeicao", "sono"].includes(i.tipo) : i.tipo !== "sono"));
    const commitments = all.filter((i) => ["evento", "google", "tarefa"].includes(i.tipo));
    const untimed = part ? [] : day.tarefasSemHorario;
    if (several && items.length === 0 && untimed.length === 0) continue;
    lines.push(`**${relativeDayLabel(day.data, ctx.today)}${part ? ` ${PART[part].label}` : ""}** · ${br(day.data)}${day.descanso ? ` · descanso ${day.descanso}` : ""}`);
    if (items.length === 0) lines.push("- Nada marcado.");
    for (const i of items) lines.push(itemLine(i));
    if (untimed.length) lines.push(`- Tarefas do dia: ${untimed.join(", ")}`);
    if (!several && commitments.length === 0) lines.push("", part ? "Nenhum compromisso nesse período." : "Nenhum compromisso além da rotina.");
    lines.push("");
  }
  if (lines.length === 0) return "Nenhum compromisso nesses dias. Adicione na [Agenda](/agenda) ou me peça, por exemplo: **marcar dentista dia 15/12 às 14h**.";
  lines.push(`Veja tudo na [Agenda](/agenda).`);
  return lines.join("\n").trim();
}

/** Procura um compromisso ou uma tarefa pelo nome nos próximos três meses. */
export async function findEvent(ctx: ToolContext, query: string): Promise<string> {
  const end = addDays(ctx.today, 90);
  const [stored, near, tasksOut] = await Promise.all([
    getEventsBetween(ctx.userId, ctx.today, end),
    call<{ dias: AgendaDayOut[] }>(ctx, "ver_agenda", { inicio: ctx.today, fim: addDays(ctx.today, 13) }),
    call<{ tarefas: TaskOut[] }>(ctx, "ver_tarefas"),
  ]);
  const entries = [
    ...expandEvents(stored, ctx.today, end).map(({ event, date }) => ({ date, start: event.startTime, end: event.endTime, title: event.title, place: event.location, task: false })),
    ...(near.data?.dias ?? []).flatMap((d) => d.itens.filter((i) => i.tipo === "google").map((i) => ({ date: d.data, start: i.inicio, end: i.fim, title: i.titulo, place: i.local ?? null, task: false }))),
    ...(tasksOut.data?.tarefas ?? []).map((t) => ({ date: t.data, start: t.hora, end: null, title: t.titulo, place: null, task: true })),
  ].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || (a.start ?? "").localeCompare(b.start ?? ""));
  const found = matchBySubject(entries, (e) => e.title, query).filter((e, i, all) => all.findIndex((x) => x.title === e.title && x.date === e.date && x.start === e.start) === i);
  // O que a pessoa pediu para lembrar também responde "que dia…?".
  const saved = found.length ? [] : matchBySubject(ctx.memories, (m) => m, query).slice(0, 3);
  if (saved.length) return ["Você me pediu para lembrar:", "", ...saved.map((m) => `- ${safeText(m)}`)].join("\n");
  if (!found.length) return `Não encontrei “${query}” nos seus compromissos e tarefas dos próximos três meses. Quer adicionar? Diga, por exemplo: **marcar ${query} sexta às 10h**. Você também pode conferir a [Agenda](/agenda).`;
  const line = (e: (typeof found)[number]) =>
    `**${e.title}**${e.task ? " (tarefa)" : ""}: ${e.date ? `${when(e.date, ctx.today)}${e.start ? `, ${e.start}${e.end ? `–${e.end}` : ""}` : e.task ? "" : ", dia inteiro"}` : "sem data"}${e.place ? ` · ${e.place}` : ""}`;
  const shown = found.slice(0, 4).map((e) => `- ${line(e)}`);
  return [...shown, ...(found.length > 4 ? [`- e mais ${found.length - 4}`] : []), "", "Veja tudo na [Agenda](/agenda)."].join("\n");
}

export function scheduleOf(ctx: ToolContext, of: MealSlot | "dormir" | "acordar"): string {
  const p = ctx.profile;
  if (of === "dormir" || of === "acordar") return `Na sua rotina, você dorme às **${p.sleepTime}** e acorda às **${p.wakeTime}**. Para mudar, veja [Ajustes › Rotina](/ajustes#rotina).`;
  const meal = p.mealTimes[of];
  if (!meal?.enabled) return `${SLOT_LABEL[of]} não está ativa na sua rotina. Ative em [Ajustes › Rotina](/ajustes#rotina).`;
  return `Na sua rotina, **${SLOT_LABEL[of].toLowerCase()}** é às **${meal.time}**${of === "pre_treino" || of === "pos_treino" ? " nos dias de treino" : ""}. Para mudar, veja [Ajustes › Rotina](/ajustes#rotina).`;
}

function taskLine(ctx: ToolContext, t: TaskOut): string {
  const day = t.data ? `${relativeDayLabel(t.data, ctx.today)}${t.hora ? ` ${t.hora}` : ""}` : "sem data";
  return `- ${t.atrasada ? "**Atrasada** · " : ""}${t.titulo} · ${day}${t.prioridade === 1 ? " · alta" : ""}`;
}

/** `date`: o dia citado vem primeiro; hoje inclui as atrasadas. */
export async function openTasks(ctx: ToolContext, date: string | null): Promise<string> {
  const r = await call<{ total: number; tarefas: TaskOut[] }>(ctx, "ver_tarefas");
  if (!r.data) return r.error ?? "Não consegui consultar as tarefas agora.";
  if (r.data.total === 0) return "Nenhuma tarefa pendente. Para criar uma, diga por exemplo: **criar tarefa fazer compras amanhã às 18h**.";
  if (date) {
    const due = r.data.tarefas.filter((t) => t.data === date || (date === ctx.today && t.data && t.data < date));
    const others = r.data.total - due.length;
    const rest = others ? `${due.length ? "Há mais" : "Há"} **${others}** ${others === 1 ? "aberta" : "abertas"} em outros dias, em [Tarefas](/agenda/tarefas).` : "Gerencie em [Tarefas](/agenda/tarefas).";
    return [due.length ? `**${capitalize(when(date, ctx.today))}:** ${plural(due.length, "tarefa", "tarefas")}` : `Nenhuma tarefa para ${when(date, ctx.today)}.`, "", ...due.slice(0, 10).map((t) => taskLine(ctx, t)), ...(due.length ? [""] : []), rest].join("\n");
  }
  const lines = [`Você tem **${r.data.total}** ${r.data.total === 1 ? "tarefa aberta" : "tarefas abertas"}:`, "", ...r.data.tarefas.slice(0, 10).map((t) => taskLine(ctx, t))];
  if (r.data.total > 10) lines.push(`- e mais ${r.data.total - 10}`);
  lines.push("", "Gerencie em [Tarefas](/agenda/tarefas).");
  return lines.join("\n");
}

/** O que ainda falta fazer hoje: tarefas, treino, compromissos e água. */
export async function leftToday(ctx: ToolContext): Promise<string> {
  const day = { inicio: ctx.today, fim: ctx.today };
  const [ag, tk, rec] = await Promise.all([call<{ dias: AgendaDayOut[] }>(ctx, "ver_agenda", day), call<{ tarefas: TaskOut[] }>(ctx, "ver_tarefas"), call<RecoveryOut>(ctx, "ver_recuperacao")]);
  const today = ag.data?.dias[0];
  if (!today || !tk.data) return "Não consegui consultar o seu dia agora.";
  const lines: string[] = [];
  if (today.treino && !today.treino.feito) lines.push(`- **Treino${today.treino.ficha ? `: ${today.treino.ficha}` : ""}** às ${today.treino.horario}`);
  for (const i of today.itens) if (["evento", "google"].includes(i.tipo) && (!i.inicio || timeToMinutes(i.fim ?? i.inicio) >= ctx.now.minutes)) lines.push(itemLine(i));
  const due = tk.data.tarefas.filter((t) => t.data && t.data <= ctx.today);
  for (const t of due.slice(0, 8)) lines.push(taskLine(ctx, t));
  const water = rec.data ? rec.data.metaAguaMl - rec.data.aguaHojeMl : 0;
  if (water > 0) lines.push(`- **Água:** ${fmt(water / 1000, 1)} L para a meta de hoje`);
  const undated = tk.data.tarefas.filter((t) => !t.data).length;
  if (!lines.length) return `Por hoje, tudo feito. Bom descanso!${undated ? ` Se quiser adiantar algo, há ${plural(undated, "tarefa", "tarefas")} sem data em [Tarefas](/agenda/tarefas).` : ""}`;
  return ["**O que falta hoje:**", "", ...lines, "", `Quer uma ordem para isso? Diga **organizar meu dia**.${undated ? ` Há também ${plural(undated, "tarefa", "tarefas")} sem data em [Tarefas](/agenda/tarefas).` : ""}`].join("\n");
}

export async function organizeDay(ctx: ToolContext): Promise<string> {
  const [ag, tk] = await Promise.all([call<{ dias: AgendaDayOut[] }>(ctx, "ver_agenda", { inicio: ctx.today, fim: ctx.today }), call<{ tarefas: TaskOut[] }>(ctx, "ver_tarefas")]);
  const day = ag.data?.dias[0];
  if (!day) return "Não consegui consultar sua agenda agora.";
  const wake = timeToMinutes(ctx.profile.wakeTime);
  const sleep = timeToMinutes(ctx.profile.sleepTime);
  const dayEnd = sleep > wake ? sleep : 24 * 60 - 1;
  const nowMin = Math.max(wake, Math.ceil(ctx.now.minutes / 15) * 15);
  const busy: Array<{ s: number; e: number }> = [];
  for (const i of day.itens) {
    if (!i.inicio || i.diaInteiro || i.tipo === "sono") continue;
    const s = timeToMinutes(i.inicio);
    const fallback = i.tipo === "refeicao" ? 30 : i.tipo === "treino" ? (ctx.profile.gymDurationMin ?? 75) + 30 : 45;
    const e = i.fim ? timeToMinutes(i.fim) : s + fallback;
    busy.push({ s, e: Math.max(e, s + 15) });
  }
  busy.sort((a, b) => a.s - b.s);
  const free: Array<{ s: number; e: number }> = [];
  let cursor = nowMin;
  for (const b of busy) {
    if (b.s - cursor >= 30) free.push({ s: cursor, e: b.s });
    cursor = Math.max(cursor, b.e);
  }
  if (dayEnd - 60 - cursor >= 30) free.push({ s: cursor, e: dayEnd - 60 });

  const tasks = (tk.data?.tarefas ?? [])
    .filter((t) => !t.hora && (t.atrasada || t.data === ctx.today || (!t.data && t.prioridade === 1)))
    .sort((a, b) => Number(b.atrasada) - Number(a.atrasada) || a.prioridade - b.prioridade)
    .slice(0, 6);
  const suggestions: Array<{ s: number; title: string; late: boolean }> = [];
  const windows = free.map((f) => ({ ...f }));
  for (const t of tasks) {
    const w = windows.find((x) => x.e - x.s >= 30);
    if (!w) break;
    suggestions.push({ s: w.s, title: t.titulo, late: t.atrasada });
    w.s += 45;
  }

  const timeline: Array<{ s: number; line: string }> = [];
  for (const i of day.itens) {
    if (!i.inicio || i.diaInteiro) continue;
    const s = timeToMinutes(i.inicio);
    if (s < nowMin - 30) continue;
    timeline.push({ s, line: itemLine(i) });
  }
  for (const s of suggestions) timeline.push({ s: s.s, line: `- **${minutesToTime(s.s)}** · ${s.title} _(sugestão${s.late ? ", atrasada" : ""})_` });
  timeline.sort((a, b) => a.s - b.s);

  const lines = [`Plano para **hoje** a partir de ${minutesToTime(nowMin)}, com o que está na sua agenda e nas tarefas:`, ""];
  if (timeline.length === 0) lines.push("- Nada marcado daqui para frente.");
  lines.push(...timeline.map((t) => t.line));
  const allDay = day.itens.filter((i) => i.diaInteiro).map((i) => i.titulo);
  if (allDay.length) lines.push("", `Dia todo: ${allDay.join(", ")}.`);
  const unplaced = tasks.length - suggestions.length;
  if (tasks.length === 0) lines.push("", "Nenhuma tarefa atrasada ou para hoje. Bom momento para adiantar algo da lista ou descansar.");
  if (unplaced > 0) lines.push("", `Não coube tempo para ${unplaced} ${unplaced === 1 ? "tarefa" : "tarefas"} hoje: considere passar para amanhã.`);
  const sleepHours = ((wake + 24 * 60 - sleep) % (24 * 60)) / 60;
  const minSleep = sleepRange(ageGroupOf(ctx.age)).min;
  lines.push(
    "",
    `Para recuperar bem, mantenha o horário de dormir (${ctx.profile.sleepTime}${sleepHours >= minSleep ? "" : `; com acordar às ${ctx.profile.wakeTime}, isso dá menos de ${minSleep} h de sono`}).`,
    `Quer fixar um horário? Diga, por exemplo: **criar tarefa caminhada de 20 minutos ${nowMin < 20 * 60 ? `hoje às ${Math.floor(nowMin / 60) + 1}h` : "amanhã às 15h"}**.`,
  );
  return lines.join("\n");
}

/* ------------------------------- Alimentação ------------------------------- */

type RecipeLine = { receita_id: string; titulo: string; preparoMin: number; faltando: string[]; nota?: string };
const recipeLine = (r: RecipeLine) =>
  `- [${r.titulo}](/nutricao/receitas/${r.receita_id}) · ${r.preparoMin} min · ${r.faltando.length === 0 ? "tem tudo em casa" : `falta ${r.faltando.slice(0, 3).join(", ")}${r.faltando.length > 3 ? "…" : ""}`}${r.nota ? ` · ${r.nota}` : ""}`;
const PICK_HINT = "Para ver o preparo aqui, diga **como faz a primeira?**";

export async function suggestMeal(ctx: ToolContext, want: { slot: MealSlot | null; date: string | null; quick: boolean; skip: string[] }): Promise<string> {
  const input = { ...(want.slot ? { refeicao: want.slot } : {}), ...(want.date && want.date >= ctx.today ? { data: want.date } : {}), ...(want.quick ? { tempo_max_min: 15 } : {}) };
  let r = await call<MealOut>(ctx, "sugerir_refeicoes", { ...input, ...(want.skip.length ? { pular: want.skip.slice(-40) } : {}) });
  // Acabaram as opções novas: volta a mostrar as primeiras.
  if (want.skip.length && r.data && !r.data.sugestoes.length) r = await call<MealOut>(ctx, "sugerir_refeicoes", input);
  const out = r.data;
  if (!out) return r.error ?? "Não consegui buscar sugestões agora.";
  const kind = want.skip.length ? "Outras opções" : "Sugestões";
  const lines = [
    want.slot || want.date || want.skip.length ? `${kind}${want.quick ? " de até 15 minutos" : ""}, já sem os itens que você não pode comer:` : `Agora é hora de **${out.refeicao.toLowerCase()}**. Sugestões${want.quick ? " de até 15 minutos" : ""} já sem os itens que você não pode comer:`,
    "",
    `**${out.refeicao}**${out.horario ? ` · ${out.horario}` : ""}${out.diaDeTreino ? " · dia de treino" : ""}`,
  ];
  if (out.jaPlanejadoParaEssaRefeicao.length) lines.push(`Você já planejou: ${out.jaPlanejadoParaEssaRefeicao.map((m) => `**${m.titulo}**${m.status === "feita" ? " (feita)" : ""}`).join(", ")}.`);
  if (out.orientacao) lines.push(out.orientacao);
  if (out.sugestoes.length === 0) lines.push("Não encontrei receitas compatíveis com os filtros. Veja todas em [Receitas](/nutricao/receitas).");
  else lines.push("", ...out.sugestoes.slice(0, 4).map((s) => recipeLine({ ...s, nota: s.avisos?.[0] })), "", PICK_HINT);
  if (out.itensEmCasa === 0) lines.push("", "Cadastre o que tem em casa na [Geladeira](/nutricao/geladeira) para eu priorizar o que dá para fazer agora.");
  lines.push("", "Comida suficiente e variada dá energia para o dia e para o treino. Se tiver fome, coma.");
  return lines.join("\n");
}

/** O perfil alimentar, sem também o que a pessoa pediu para evitar só desta vez ("sem carne", "sem lactose"). */
function without(profile: Awaited<ReturnType<typeof getNutritionKit>>["profile"], avoid: string[]) {
  if (!avoid.length) return profile;
  const meat = avoid.some((a) => /\bcarnes?\b/.test(normalizeText(a)) && !/\bcarnes? de\b/.test(normalizeText(a)));
  const allergens = avoid.flatMap((a) => (/\bgluten\b/.test(normalizeText(a)) ? (["gluten"] as const) : /\b(?:lactose|leite)\b/.test(normalizeText(a)) ? (["leite"] as const) : []));
  return {
    ...profile,
    dislikes: [...profile.dislikes, ...avoid],
    allergies: [...new Set([...profile.allergies, ...allergens])],
    dietaryPattern: meat && profile.dietaryPattern !== "vegano" ? "vegetariano" : profile.dietaryPattern,
  };
}

/** Receitas do app que levam um ingrediente ou têm o nome pedido. */
export async function searchRecipes(ctx: ToolContext, want: { query: string; avoid: string[]; slot: MealSlot | null; quick: boolean; skip: string[] }): Promise<string> {
  const kit = await getNutritionKit(ctx.userId, ctx.profile, ctx.today);
  const profile = without(kit.profile, want.avoid);
  const less = want.avoid.length ? ` sem ${list(want.avoid)}` : "";
  const subject = `${want.query ? ` com **${want.query}**` : ""}${less && `**${less}**`}`;
  const key = resolveIngredientKey(want.query);
  const words = normalizeText(want.query).split(" ").filter((w) => w.length > 2);
  const inTitle = (title: string) => words.length > 0 && words.every((w) => normalizeText(title).includes(w.replace(/s$/, "")));
  const all = kit.recipeLikes
    .filter((r) => !want.query || inTitle(r.title) || (key !== null && r.ingredients.some((i) => i.key === key && !i.optional)))
    .filter((r) => (!want.slot || r.slots.includes(want.slot)) && (!want.quick || r.prepMinutes <= 20))
    .map((r) => evaluateRecipe(r, kit.pantry, profile));
  const allowed = all.filter((e) => e.allowed);
  if (!allowed.length) {
    if (all.length) return want.avoid.length ? `Não encontrei receitas do app${want.query ? ` com “${want.query}”` : ""}${less}${want.quick ? " e rápidas" : ""}. Veja a lista completa em [Receitas](/nutricao/receitas), com filtros por ingrediente, ou diga outro prato.` : `As receitas com ${want.query} têm algo que você não pode ou não quer comer (${all[0]!.blockedReasons[0] ?? "restrição do seu perfil"}). Veja outras em [Receitas](/nutricao/receitas) ou diga outro ingrediente.`;
    return `Não encontrei receitas do app com “${want.query}”${want.slot ? ` para ${SLOT_LABEL[want.slot].toLowerCase()}` : ""}. Veja a lista completa em [Receitas](/nutricao/receitas) ou diga outro ingrediente.`;
  }
  const fresh = allowed.filter((e) => !want.skip.includes(e.recipe.id));
  const shown = (fresh.length ? fresh : allowed).sort((a, b) => Number(inTitle(b.recipe.title)) - Number(inTitle(a.recipe.title)) || a.missing.length - b.missing.length || a.recipe.prepMinutes - b.recipe.prepMinutes).slice(0, 5);
  return [
    `Receitas${want.slot ? ` para ${SLOT_LABEL[want.slot].toLowerCase()}` : ""}${subject}${want.quick ? ", rápidas" : ""}, já sem os itens que você não pode comer:`,
    "",
    ...shown.map((e) => recipeLine({ receita_id: e.recipe.id, titulo: e.recipe.title, preparoMin: e.recipe.prepMinutes, faltando: e.missing.map((m) => m.name) })),
    "",
    PICK_HINT,
  ].join("\n");
}

export async function fromIngredients(ctx: ToolContext, said: string[], slot: MealSlot | null): Promise<string> {
  let items = said;
  const usingPantry = items.length === 0;
  if (usingPantry) {
    items = (await call<PantryOut>(ctx, "ver_geladeira")).data?.emCasa.map((p) => p.nome) ?? [];
    if (items.length === 0) return "Sua geladeira no app está vazia. Cadastre os itens na [Geladeira](/nutricao/geladeira) ou me diga o que tem, por exemplo: **o que posso fazer com ovo, tomate e pão?**";
  }
  const r = await call<RecipesOut>(ctx, "receitas_com_ingredientes", { ingredientes: items.slice(0, 30), ...(slot ? { refeicao: slot } : {}) });
  if (!r.data) return r.error ?? "Não consegui buscar receitas agora.";
  if (r.data.receitas.length === 0) return "Não encontrei receitas do app com esses ingredientes que respeitem suas restrições. Veja a lista completa em [Receitas](/nutricao/receitas).";
  const lines = [
    usingPantry ? `Com os **${items.length} itens** cadastrados na sua geladeira:` : `Com ${items.slice(0, 6).join(", ")}${items.length > 6 ? "…" : ""}:`,
    "",
    ...r.data.receitas.slice(0, 5).map((x) => `- [${x.titulo}](/nutricao/receitas/${x.receita_id}) · ${x.preparoMin} min · ${x.refeicoes.slice(0, 2).join(", ")} · ${x.faltando.length === 0 ? "**dá para fazer agora**" : `falta ${x.faltando.slice(0, 3).join(", ")}`}`),
  ];
  if (!r.data.receitas.some((x) => x.faltando.length === 0)) lines.push("", "Nenhuma fica completa só com isso; as primeiras são as que menos faltam. Itens básicos (sal, óleo, água) contam como disponíveis.");
  lines.push("", PICK_HINT);
  return lines.join("\n");
}

export async function openRecipe(ctx: ToolContext, id: string): Promise<string> {
  const r = await call<RecipeOut>(ctx, "ver_receita", { receita_id: id });
  const d = r.data;
  if (!d) return r.error ?? "Não consegui abrir essa receita agora.";
  if (!d.permitidaParaAPessoa) return `**${d.titulo}** não é indicada para você: ${d.motivosDoBloqueio?.join("; ") ?? "tem algo que está nas suas restrições"}. Posso sugerir outra: diga **outra opção**.`;
  const missing = d.ingredientes.filter((i) => i.falta && !i.opcional);
  return [
    `**${d.titulo}** · ${d.preparoMin} min · ${plural(d.porcoes, "porção", "porções")}`,
    "",
    "**Ingredientes:**",
    ...d.ingredientes.map((i) => `- ${i.nome}${i.quantidade ? `: ${i.quantidade}` : ""}${i.opcional ? " (opcional)" : ""}${i.falta ? " · **falta em casa**" : ""}`),
    "",
    "**Preparo:**",
    ...d.passos.map((p, i) => `${i + 1}. ${p}`),
    ...(d.dicas ? ["", `**Dica:** ${d.dicas}`] : []),
    "",
    `${missing.length ? `Falta ${list(missing.map((i) => i.nome.toLowerCase()))}. Para comprar, diga **coloca o que falta na lista**. ` : ""}Substituições e fotos do passo a passo em [${d.titulo}](${d.link}).`,
  ].join("\n");
}

export async function fridge(ctx: ToolContext, expiring: boolean, item: string | null): Promise<string> {
  const r = await call<PantryOut>(ctx, "ver_geladeira");
  if (!r.data) return r.error ?? "Não consegui consultar a geladeira agora.";
  const items = r.data.emCasa;
  if (!items.length) return "Sua geladeira no app está vazia. Cadastre em [Geladeira](/nutricao/geladeira) ou diga, por exemplo: **comprei leite, ovos e banana**.";
  if (item) {
    const key = resolveIngredientKey(item);
    const stem = normalizeText(item).replace(/s$/, "");
    const found = items.filter((i) => (key !== null && resolveIngredientKey(i.nome) === key) || normalizeText(i.nome).includes(stem));
    return found.length
      ? `Tem: ${list(found.map((i) => `**${i.nome}**${i.vence ? ` (vence ${when(i.vence, ctx.today)})` : ""}`))}, pelo que está na sua [Geladeira](/nutricao/geladeira).`
      : `Não vi **${item}** na sua [Geladeira](/nutricao/geladeira) do app. Se tiver em casa, diga **comprei ${item}**; se precisar, diga **adiciona ${item} na lista**.`;
  }
  const soon = items.filter((i) => i.vence && diffDays(ctx.today, i.vence) <= 3).sort((a, b) => a.vence!.localeCompare(b.vence!));
  const lines = soon.length ? ["**Use logo:**", ...soon.map((i) => `- ${i.nome} · ${i.vence! < ctx.today ? `venceu ${when(i.vence!, ctx.today)}` : `vence ${when(i.vence!, ctx.today)}`}`), ""] : expiring ? ["Nada vencendo nos próximos três dias.", ""] : [];
  if (!expiring) lines.push(`**Em casa (${items.length}):** ${items.slice(0, 40).map((i) => i.nome).join(", ")}${items.length > 40 ? "…" : ""}.`, "");
  lines.push(`Veja ou edite em [Geladeira](/nutricao/geladeira). Para ideias com isso, pergunte **o que posso fazer com o que tenho?**`);
  return lines.join("\n");
}

export async function shopping(ctx: ToolContext): Promise<string> {
  const r = await call<PantryOut>(ctx, "ver_geladeira");
  if (!r.data) return r.error ?? "Não consegui consultar a lista agora.";
  const items = r.data.listaDeCompras;
  if (!items.length) return "Sua lista de compras está vazia. Para incluir algo, diga, por exemplo: **adiciona leite e ovos na lista**.";
  return [`**Falta comprar (${items.length}):**`, "", ...items.slice(0, 25).map((i) => `- ${i.nome}${i.quantidade ? ` (${i.quantidade})` : ""}`), ...(items.length > 25 ? [`- e mais ${items.length - 25}`] : []), "", "Marque o que já pegou em [Compras](/nutricao/compras)."].join("\n");
}

export async function foodDiary(ctx: ToolContext, date: string): Promise<string> {
  const r = await call<DiaryOut>(ctx, "ver_diario_alimentar", { inicio: date, fim: date });
  if (!r.data) return r.error ?? "Não consegui consultar o diário agora.";
  const day = r.data.dias.find((d) => d.data === date);
  if (!day) return `Não há nada registrado no diário alimentar ${date === ctx.today ? "de hoje" : `de ${when(date, ctx.today)}`}. Registre em [Alimentação › Diário](/nutricao/diario).`;
  const lines = [`**O que você registrou ${date === ctx.today ? "hoje" : when(date, ctx.today)}:**`, ""];
  for (const meal of day.refeicoes) lines.push(`- **${meal.refeicao}:** ${meal.itens.map((i) => `${i.alimento}${i.porcao ? ` (${i.porcao})` : ""}`).join(", ")}`);
  if (day.totaisAproximados && !isMinorOrUnknown(ctx.age)) lines.push("", `Valores aproximados: ${fmt(day.totaisAproximados.kcal)} kcal e ${fmt(day.totaisAproximados.proteinaG)} g de proteína.`);
  lines.push("", "Detalhes em [Alimentação › Diário](/nutricao/diario).");
  return lines.join("\n");
}

/** O que a maioria quer dizer com o nome curto, entre os vários itens parecidos da TACO. */
export const COMMON_FOODS: Record<string, string> = {
  ovo: "Ovo, de galinha, inteiro, cozido/10minutos",
  ovos: "Ovo, de galinha, inteiro, cozido/10minutos",
  banana: "Banana, prata, crua",
  arroz: "Arroz, tipo 1, cozido",
  "arroz integral": "Arroz, integral, cozido",
  feijao: "Feijão, carioca, cozido",
  frango: "Frango, peito, sem pele, grelhado",
  "peito de frango": "Frango, peito, sem pele, grelhado",
  leite: "Leite, de vaca, integral",
  pao: "Pão, trigo, francês",
  "pao frances": "Pão, trigo, francês",
  batata: "Batata, inglesa, cozida",
  "batata doce": "Batata, doce, cozida",
  queijo: "Queijo, minas, frescal",
  salmao: "Salmão, sem pele, fresco, grelhado",
  amendoim: "Amendoim, grão, cru",
  aveia: "Aveia, flocos, crua",
};

function foodNamed(name: string): Food | null {
  const plain = normalizeText(name).trim();
  const found = searchFoods(COMMON_FOODS[plain] ?? plain, 1)[0] ?? searchFoods(plain.replace(/s\b/g, ""), 1)[0];
  return found ?? null;
}

/** Nutrientes de um alimento (TACO). Para menores, sem números: só do que ele é boa fonte. */
export function foodFacts(ctx: ToolContext, name: string): string {
  const food = foodNamed(name);
  const title = food?.name.replace(/\/(\d+)\s*minutos/, " por $1 minutos");
  if (!food) return `Não encontrei “${name}” na tabela de alimentos do app. Tente um nome mais simples, como **ovo** ou **arroz integral**.`;
  const p = food.per100;
  const num = (v: Food["per100"]["kcal"]) => (typeof v === "number" ? v : 0);
  // Limites de "fonte" por 100 g da RDC 54/2012 (15% da ingestão diária de cálcio e ferro).
  const source = [num(p.proteinG) >= 6 && "proteína", num(p.fiberG) >= 3 && "fibras", num(p.calciumMg) >= 150 && "cálcio", num(p.ironMg) >= 2.1 && "ferro"].filter((x): x is string => Boolean(x));
  const good = source.length ? `É boa fonte de ${list(source)}.` : null;
  if (isMinorOrUnknown(ctx.age)) return [`**${title}**`, "", good ?? "Pode fazer parte de uma alimentação variada.", "Na sua idade, o app não mostra calorias nem números: o que conta é comer bem e variado. Dúvidas? Converse com seus responsáveis ou com um nutricionista."].join("\n");
  const measure = food.measures[0];
  return [
    `**${title}**, em 100 g${measure ? ` (${measure.label}: cerca de ${fmt(measure.grams)} g)` : ""}:`,
    "",
    ...(["kcal", "proteinG", "carbsG", "fatG", "fiberG"] as const).map((k) => `- ${NUTRIENT_NAME[k]}: ${formatNutrient(k, p[k])}`),
    "",
    ...(good ? [good] : []),
    "Fonte: TACO (NEPA/UNICAMP). Os valores mudam com a marca e o preparo. Para registrar o que comeu, use o [Diário](/nutricao/diario).",
  ].join("\n");
}
const NUTRIENT_NAME = { kcal: "Energia", proteinG: "Proteína", carbsG: "Carboidrato", fatG: "Gordura", fiberG: "Fibra" } as const;

/* --------------------------- Recuperação e evolução --------------------------- */

export async function water(ctx: ToolContext): Promise<string> {
  const d = (await call<RecoveryOut>(ctx, "ver_recuperacao")).data;
  if (!d) return "Não consegui consultar a água agora.";
  const left = d.metaAguaMl - d.aguaHojeMl;
  return `**Água hoje:** ${fmt(d.aguaHojeMl / 1000, 2)} de ${fmt(d.metaAguaMl / 1000, 1)} L. ${left > 0 ? `Faltam ${fmt(left / 1000, 2)} L; vá bebendo aos poucos ao longo do dia.` : "Meta do dia batida!"}\n\nRegistre em [Água](/nutricao/agua).`;
}

export async function sleepReport(ctx: ToolContext): Promise<string> {
  const d = (await call<RecoveryOut>(ctx, "ver_recuperacao")).data;
  if (!d) return "Não consegui consultar o sono agora.";
  const nights = d.sono7noites.filter((s) => s.minutos > 0).sort((a, b) => b.data.localeCompare(a.data));
  const range = d.sonoRecomendado ?? sleepRange(ageGroupOf(ctx.age)).text;
  if (!nights.length) return `Nenhuma noite registrada nos últimos 7 dias. Registre em [Sono](/recuperacao/sono). Referência para a sua idade: ${range}.`;
  const avg = nights.reduce((a, s) => a + s.minutos, 0) / nights.length;
  return [
    `**Média de ${hours(avg)}** em ${plural(nights.length, "noite registrada", "noites registradas")} nos últimos 7 dias (referência para a sua idade: ${range}).`,
    "",
    ...nights.map((s) => `- ${capitalize(when(s.data, ctx.today))}: **${hours(s.minutos)}** (${s.dormiu} às ${s.acordou})`),
    "",
    avg < sleepRange(ageGroupOf(ctx.age)).min * 60 ? "Tente antecipar a hora de deitar em 15 minutos por noite." : "Bom ritmo. Manter o horário ajuda mais do que compensar no fim de semana.",
    "",
    "Detalhes em [Sono](/recuperacao/sono).",
  ].join("\n");
}

export async function recovery(ctx: ToolContext, { pain, tired }: { pain: boolean; tired: boolean }): Promise<string> {
  const r = await call<RecoveryOut>(ctx, "ver_recuperacao");
  const d = r.data;
  if (!d) return r.error ?? "Não consegui consultar a recuperação agora.";
  const lines: string[] = [];
  if (pain) {
    lines.push("**Com dor, não treine a região afetada.** Se for forte, aguda, com inchaço ou não melhorar, procure um médico ou fisioterapeuta. Se quiser, diga “marcar descanso amanhã” ou registre a dor no [check-in](/recuperacao).", "");
  } else if (tired) {
    lines.push("**Cansaço também é sinal.** Se for só um dia puxado, um treino mais leve ou um descanso resolve. Se durar mais de uma ou duas semanas, converse com um profissional de saúde.", "");
  }
  if (d.prontidao.nota !== null && pain && !d.prontidao.dor) {
    lines.push(`Seu check-in de hoje (prontidão ${d.prontidao.nota}/100) não registra dor. Atualize o [check-in](/recuperacao) para o app ajustar as recomendações.`);
  } else if (d.prontidao.nota !== null) {
    lines.push(`**Prontidão de hoje: ${d.prontidao.nota}/100** (${d.prontidao.nivel})`);
    for (const rec of d.prontidao.recomendacoes.slice(0, 3)) lines.push(`- ${rec}`);
  } else {
    lines.push(`Sem dados de prontidão hoje. Faça o [check-in](/recuperacao)${d.prontidao.temSonoHoje ? "" : " e registre o sono"} para eu avaliar.`);
  }
  const nights = d.sono7noites.filter((s) => s.minutos > 0);
  if (nights.length) {
    const avg = nights.reduce((a, s) => a + s.minutos, 0) / nights.length;
    lines.push("", `**Sono:** ${nights.length === 1 ? `${hours(avg)} na última noite registrada` : `média de ${hours(avg)} nas últimas ${nights.length} noites registradas`} (referência para a sua idade: ${d.sonoRecomendado ?? sleepRange(ageGroupOf(ctx.age)).text}).`);
  }
  lines.push(`**Água hoje:** ${fmt(d.aguaHojeMl / 1000, 1)} de ${fmt(d.metaAguaMl / 1000, 1)} L.`);
  if (d.descansosPlanejados.length) lines.push(`**Descansos planejados:** ${d.descansosPlanejados.map((x) => `${when(x.data, ctx.today)} (${x.tipo})`).join(", ")}.`);
  lines.push("", "Detalhes em [Recuperação](/recuperacao).");
  return lines.join("\n");
}

function delta(cur: number | null, prev: number | null, unit: (v: number) => string, before = "à semana anterior"): string {
  if (cur === null || prev === null) return "";
  const d = cur - prev;
  // "0 a mais" também é igual.
  if (unit(Math.abs(d)) === unit(0)) return ` (igual ${before})`;
  return ` (${unit(Math.abs(d))} ${d > 0 ? "a mais" : "a menos"})`;
}

export async function weekly(ctx: ToolContext, day: string, focus: "treinos" | null): Promise<string> {
  const r = await call<WeeklyOut>(ctx, "ver_resumo_semanal", { semana: day });
  if (!r.data) return r.error ?? "Não consegui calcular o resumo agora.";
  const c = r.data.semanaAtual;
  const p = r.data.semanaAnterior;
  const past = c.complete && day < ctx.today;
  if (focus === "treinos") {
    return `${past ? "Na semana passada" : "Nesta semana"}, você ${past ? "treinou" : "já treinou"} **${c.sessionsDone} de ${c.sessionsPlanned}** ${c.sessionsPlanned === 1 ? "treino planejado" : "treinos planejados"}${delta(c.sessionsDone, p.sessionsDone, (v) => fmt(v))}${c.setsDone ? `, com ${plural(c.setsDone, "série", "séries")} e ${fmt(c.volumeKg)} kg de volume` : ""}. Veja cada um no [histórico](/treino/historico).`;
  }
  const sunday = addDays(day, (7 - weekdayOf(day)) % 7);
  const period = past ? (diffDays(sunday, ctx.today) <= 7 ? `Semana passada (até ${formatDayMonth(sunday)})` : `Semana de ${formatDayMonth(addDays(sunday, -6))} a ${formatDayMonth(sunday)}`) : c.complete ? "Semana completa" : `Semana em andamento (${c.elapsedDays} de 7 dias), comparada aos mesmos dias da semana anterior`;
  return [`**${period}**`, "", ...periodLines(ctx, c, p), "", `Relatório completo com gráficos em [Relatório da semana](/evolucao/relatorio${past ? `?periodo=semana&semana=${addDays(sunday, -6)}` : ""}).`].join("\n");
}

/** O mês até hoje, comparado aos mesmos dias do mês anterior. */
export async function monthly(ctx: ToolContext): Promise<string> {
  const period = monthPeriod(null, ctx.today);
  const sleep = sleepRange(ageGroupOf(ctx.age));
  const [c, p] = await Promise.all([
    getPeriodSummary(ctx.userId, ctx.profile, period.start, period.end, period.cutoff, sleep),
    getPeriodSummary(ctx.userId, ctx.profile, period.prevStart, period.prevEnd, period.prevCutoff, sleep),
  ]);
  return [
    `**${period.label}** (${period.elapsedDays} de ${period.totalDays} dias), comparado aos mesmos dias do mês anterior`,
    "",
    ...periodLines(ctx, { ...c, complete: period.complete }, p, "ao mês anterior"),
    "",
    `Relatório completo com gráficos em [Relatório do mês](/evolucao/relatorio?${period.query}).`,
  ].join("\n");
}

const TO: Record<string, string> = { em: "a", no: "ao", na: "à", nos: "aos", nas: "às" };

/** Um período já passado ou em andamento ("em novembro", "neste ano"), comparado ao igual logo antes, quando a pessoa já usava o app. */
export async function recap(ctx: ToolContext, span: PastSpan): Promise<string> {
  const start = span.start ?? span.end;
  const sleep = sleepRange(ageGroupOf(ctx.age));
  const since = await firstDay(ctx.userId, ctx.profile.timezone, span.end);
  if (since > span.end) return `Você ainda não usava o app ${span.text}: seus registros começam em ${formatDayMonth(since)}.`;
  const before = span.before && since <= span.before.end ? span.before : null;
  const [c, p] = await Promise.all([
    getPeriodSummary(ctx.userId, ctx.profile, start, span.end, span.end, sleep, since),
    before && getPeriodSummary(ctx.userId, ctx.profile, before.start, before.end, before.end, sleep, since),
  ]);
  const to = before?.text.replace(/^(?:em|n[oa]s?)\b/, (w) => TO[w] ?? w);
  return [
    `**${capitalize(span.text)}** (${br(start)} a ${br(span.end)})${to ? `, em comparação ${to}` : ""}`,
    "",
    ...periodLines(ctx, { ...c, complete: span.end < ctx.today }, p, to),
    "",
    span.report ? `Relatório completo com gráficos em [Relatório do período](/evolucao/relatorio?${span.report}).` : "Gráficos por semana, mês e ano em [Relatório](/evolucao/relatorio).",
  ].join("\n");
}

function periodLines(ctx: ToolContext, c: Summary, p: Summary | null, before?: string): string[] {
  const sleep = sleepRange(ageGroupOf(ctx.age));
  const lines: string[] = [];
  lines.push(`- **Treinos:** ${c.sessionsDone} de ${c.sessionsPlanned}${delta(c.sessionsDone, p?.sessionsDone ?? null, (v) => fmt(v), before)}${c.setsDone ? ` · ${plural(c.setsDone, "série", "séries")}${c.volumeKg > 0 ? ` · ${fmt(c.volumeKg)} kg de volume` : ""}` : ""}${c.avgEffort !== null ? ` · esforço médio ${fmt(c.avgEffort, 1)}/10` : ""}`);
  lines.push(
    c.sleepAvgMin !== null
      ? `- **Sono:** média de ${hours(c.sleepAvgMin)}${delta(c.sleepAvgMin, p?.sleepAvgMin ?? null, hours, before)} · ${c.nightsInRange} de ${c.nightsLogged} noites entre ${sleep.min} e ${sleep.max} h`
      : "- **Sono:** nenhuma noite registrada",
  );
  lines.push(
    c.hydrationAvgMl !== null
      ? `- **Água:** média de ${fmt(c.hydrationAvgMl / 1000, 1)} L por dia · meta batida em ${c.hydrationDaysOnGoal} de ${c.hydrationDaysLogged} dias`
      : "- **Água:** nenhum registro",
  );
  if (c.readinessAvg !== null) lines.push(`- **Prontidão média:** ${fmt(c.readinessAvg)}/100${delta(c.readinessAvg, p?.readinessAvg ?? null, (v) => fmt(v), before)}`);
  if (c.painDays > 0) lines.push(`- **Dor relatada** em ${c.painDays} ${c.painDays === 1 ? "dia" : "dias"}. Se persistir, procure um profissional de saúde.`);
  if (c.habitsTarget > 0) lines.push(`- **Hábitos:** ${fmt(c.habitsDone)} de ${fmt(c.habitsTarget)} (${Math.round((c.habitsDone / c.habitsTarget) * 100)}%)`);
  lines.push(`- **Tarefas concluídas:** ${c.tasksCompleted}${delta(c.tasksCompleted, p?.tasksCompleted ?? null, (v) => fmt(v), before)}`);
  if (c.mobilityMinutes > 0) lines.push(`- **Mobilidade:** ${fmt(c.mobilityMinutes)} min`);
  if (c.journalEntries > 0) lines.push(`- **Diário:** ${c.journalEntries} ${c.journalEntries === 1 ? "registro" : "registros"}`);
  const focusOn: string[] = [];
  if (c.sessionsPlanned > 0 && c.sessionsDone < c.sessionsPlanned && c.complete) focusOn.push("cumprir os treinos planejados");
  if (c.sleepAvgMin !== null && c.sleepAvgMin < sleep.min * 60) focusOn.push(`dormir mais cedo para chegar a ${sleep.min} h`);
  if (c.nightsLogged === 0) focusOn.push("registrar o sono");
  if (c.hydrationDaysLogged > 0 && c.hydrationDaysOnGoal < c.hydrationDaysLogged) focusOn.push("beber água ao longo do dia");
  if (focusOn.length) lines.push("", `Foco sugerido: ${focusOn.join(", ")}.`);
  return lines;
}

export async function habitsToday(ctx: ToolContext): Promise<string> {
  const start = addDays(ctx.today, -6);
  const habits = await getHabitsWithLogs(ctx.userId, start, ctx.today);
  if (!habits.length) return "Você ainda não tem hábitos. Crie o primeiro em [Hoje › Hábitos](/hoje#habitos): um pequeno, que caiba no seu dia.";
  const forToday = habits.filter((h) => h.targetDays.includes(weekdayOf(ctx.today)));
  const done = forToday.filter((h) => h.doneDates.includes(ctx.today)).length;
  return [
    forToday.length ? `**Hábitos de hoje:** ${done} de ${forToday.length} feitos` : "Nenhum hábito marcado para hoje.",
    "",
    ...(forToday.length ? forToday : habits).slice(0, 12).map((h) => `- ${h.name} · ${h.doneDates.includes(ctx.today) ? "**feito hoje**" : "a fazer"} · ${plural(h.doneDates.length, "dia", "dias")} nos últimos 7`),
    "",
    "Marque em [Hoje › Hábitos](/hoje#habitos).",
  ].join("\n");
}

export function bodyWeight(ctx: ToolContext): string {
  if (isMinorOrUnknown(ctx.age)) return "Na sua idade, o app não acompanha peso: o corpo está em crescimento, e o que conta é comer bem, treinar com segurança e dormir. Se isso te preocupa, converse com seus responsáveis e com um médico ou nutricionista.";
  const { weightKg: kg } = bodyOf(ctx.userId, ctx.profile);
  return [
    kg ? `No seu perfil está **${fmt(kg, 1)} kg**.` : "Você não informou o peso no perfil.",
    "O app guarda só o valor atual, sem histórico, então não sei dizer se mudou. Você pode atualizar em [Ajustes](/ajustes#perfil).",
    "Para acompanhar de verdade, olhe também a força, a disposição e as medidas: diga **como está minha evolução?**",
  ].join("\n\n");
}

/** "posso comer camarão?": confere alergias, padrão alimentar e gostos do perfil antes de responder. */
export function canEat(ctx: ToolContext, foods: string[]): string {
  const p = ctx.profile;
  const names = list(foods.map((f) => `**${f.toLowerCase()}**`));
  const allergies = foods.flatMap((f) => detectAllergensInText(f)).filter((a) => p.allergies.includes(a));
  const serious = allergies.filter((a) => a !== "lactose");
  if (serious.length) return `**Melhor não.** Seu perfil tem alergia ou restrição a **${list([...new Set(serious)].map((a) => ALLERGEN_LABEL[a].toLowerCase()))}**, e ${names} costuma levar isso. Na dúvida, leia o rótulo e pergunte ao seu médico. Suas restrições ficam em [Ajustes › Alimentação](/ajustes#alimentacao).`;
  if (allergies.length) return `Seu perfil tem **intolerância à lactose**: prefira a versão sem lactose de ${names}. Para outra ideia, pergunte **o que posso comer agora?**`;
  const diet = p.dietaryPattern as DietaryPattern;
  const off = foods.filter((f) => !isDietCompatible([resolveIngredientKey(f) ?? ""], diet));
  if (off.length) return `Pelo seu perfil, você segue o padrão **${(DIET_LABEL[diet] ?? diet).toLowerCase()}**, então ${list(off.map((f) => `**${f.toLowerCase()}**`))} fica de fora das sugestões. Se mudou, ajuste em [Ajustes › Alimentação](/ajustes#alimentacao).`;
  const unknown = foods.filter((f) => !isFood(f) && !detectAllergensInText(f).length);
  if (unknown.length && p.allergies.length) return `Não conheço ${list(unknown.map((f) => `**${f.toLowerCase()}**`))} para conferir com as suas restrições (${list(p.allergies.map((a) => (ALLERGEN_LABEL[a as Allergen] ?? a).toLowerCase()))}). Leia o rótulo ou pergunte os ingredientes antes de comer.`;
  return `Pelo que está no seu perfil, **pode, sim**. Nenhum alimento sozinho engorda, emagrece ou estraga a alimentação: o que conta é a variedade e a quantidade no dia a dia. Se ${foods.length > 1 ? "algum deles" : "ele"} costuma fazer mal a você, ou se você tem uma condição de saúde, siga a orientação do seu médico ou nutricionista.\n\nQuer ver receitas? Diga **receita com ${foods[0]!.toLowerCase()}**.`;
}

/** O que significa uma palavra de treino ou alimentação. */
export function term(name: string): string {
  const t = findTerm(name);
  return t ? `**${t.title}:** ${t.text}` : "Não conheço esse termo ainda.";
}

export function countdown(ctx: ToolContext, date: string, name: string): string {
  const days = diffDays(ctx.today, date);
  const label = name || when(date, ctx.today);
  if (days === 0) return name ? `É hoje: **${name}**!` : "É hoje!";
  return `${days === 1 ? "Falta **1 dia**" : `Faltam **${days} dias**`} para ${name ? `o **${label}**` : `**${label}**`} (${formatDateLong(date)}).`;
}

export function todayInfo(ctx: ToolContext): string {
  return `Hoje é **${formatDateLong(ctx.today)}**, e agora são **${minutesToTime(ctx.now.minutes)}** no fuso do seu perfil. Quer ver o dia? Diga **o que tenho hoje?**`;
}

export async function progress(ctx: ToolContext): Promise<string> {
  const r = await call<ProgressOut>(ctx, "ver_evolucao");
  const s = r.data;
  if (!s) return r.error ?? "Não consegui consultar sua evolução agora.";
  const lines: string[] = [];
  lines.push(
    s.semanasSeguidasComTreino > 0
      ? `**Constância:** ${s.semanasSeguidasComTreino} ${s.semanasSeguidasComTreino === 1 ? "semana seguida" : "semanas seguidas"} com treino · ${s.semanasAtivas} semanas ativas.`
      : `**Constância:** ${s.semanasAtivas} semanas ativas nas últimas 8. Um treino nesta semana já começa uma nova sequência.`,
  );
  const atual = s.semanas[s.semanas.length - 1];
  if (atual) {
    const parts = [`${atual.treinos}${atual.planejados ? ` de ${atual.planejados}` : ""} treinos`];
    if (atual.habitosPct !== null) parts.push(`hábitos ${atual.habitosPct}%`);
    if (atual.diasNaMetaDeAguaPct !== null) parts.push(`água na meta em ${atual.diasNaMetaDeAguaPct}% dos dias`);
    lines.push(`**Esta semana:** ${parts.join(" · ")}.`);
  }
  // Metade mais recente contra a metade anterior das 8 semanas: responde "estou evoluindo?".
  const half = Math.floor(s.semanas.length / 2);
  const count = (from: number, to: number) => s.semanas.slice(from, to).reduce((a, w) => a + w.treinos, 0);
  const [before, recent] = [count(0, half), count(half, s.semanas.length)];
  if (before + recent > 0) lines.push(`**Tendência:** ${recent} ${recent === 1 ? "treino" : "treinos"} nas últimas 4 semanas, contra ${before} nas 4 anteriores${recent > before ? ". Você está evoluindo." : recent === before ? ". Ritmo mantido." : ". Dá para retomar aos poucos."}`);
  if (s.metasAtivas.length) {
    lines.push("", "**Metas:**");
    for (const g of s.metasAtivas.slice(0, 4)) lines.push(`- ${g.meta}${g.alvo !== null ? ` · ${g.atual !== null ? fmt(g.atual, 2) : "—"} de ${fmt(g.alvo, 2)}${g.unidade ? ` ${g.unidade}` : ""}` : ""}`);
  } else {
    lines.push("", s.metasConcluidas > 0 ? `**Metas:** ${s.metasConcluidas} concluídas. Que tal definir a próxima em [Metas](/evolucao/metas)?` : "**Metas:** nenhuma ativa. Crie a primeira em [Metas](/evolucao/metas).");
  }
  if (s.forca.length || s.marcasPessoais.length) {
    lines.push("", "**Recordes:**");
    for (const f of s.forca.slice(0, 3)) lines.push(`- ${f.exercicio}: ${fmt(f.melhorCargaKg, 1)} kg × ${f.reps} (${br(f.data)})`);
    for (const m of s.marcasPessoais.slice(0, 3)) lines.push(`- ${m.marca}: ${fmt(m.valor, 2)} ${m.unidade} (${br(m.data)})`);
  }
  lines.push("", "Veja tudo em [Evolução](/evolucao).");
  return lines.join("\n");
}

/* ----------------------------- Perfil e orientação ----------------------------- */

export function profileInfo(ctx: ToolContext, what: ProfileTopic): string {
  const p = ctx.profile;
  if (what === "objetivos") {
    const goals = p.goals.map((g) => GOAL_LABEL[g] ?? g);
    return goals.length ? `Seus objetivos no app: **${list(goals)}**. Eles guiam as sugestões de treino e alimentação. Para mudar, veja [Ajustes](/ajustes).` : "Você ainda não escolheu objetivos. Defina em [Ajustes](/ajustes) para as sugestões ficarem mais certeiras.";
  }
  if (what === "restricoes") {
    const allergies = p.allergies.map((a) => (ALLERGEN_LABEL[a as Allergen] ?? a).toLowerCase());
    return [
      `- **Alergias e intolerâncias:** ${allergies.length ? list(allergies) : "nenhuma cadastrada"}`,
      `- **Padrão alimentar:** ${(DIET_LABEL[p.dietaryPattern as DietaryPattern] ?? p.dietaryPattern).toLowerCase()}`,
      `- **Não gosta de:** ${p.dislikes.length ? list(p.dislikes) : "nada informado"}`,
      "",
      "As receitas sugeridas já respeitam isso. Para mudar, veja [Ajustes › Alimentação](/ajustes#alimentacao).",
    ].join("\n");
  }
  if (what === "eu") return `Seu nome no app é **${ctx.userName}**${ctx.age !== null ? ` e você tem **${ctx.age} anos**` : ""}, pelo seu cadastro. Para mudar o nome, veja [Ajustes](/ajustes). Se quiser que eu guarde mais alguma coisa, diga por exemplo **lembre que eu treino melhor de manhã**.`;
  const days = p.gymDays.length ? `${list(p.gymDays.map((d) => weekdayLong(d)))}, às ${p.gymTime}` : "sem dias definidos";
  return [`- **Nível:** ${(LEVEL_LABEL[p.experienceLevel] ?? p.experienceLevel).toLowerCase()}, treinando ${placePhrase(p.trainingPlace)}`, `- **Dias:** ${days} (${p.gymDurationMin} min)`, "", "Para mudar, veja [Ajustes › Rotina](/ajustes#rotina)."].join("\n");
}

const SCREEN: Record<ScreenKey, string> = {
  convites: "Convide pelo seu link em [Convidar amigos](/convites): lá também estão as regras de quando um convite vale. Para menores de 18 anos, os convites ficam desligados.",
  pontos:
    "Seus pontos ficam em [Evolução › Pontos e ranking](/evolucao/ranking), com o que cada parte do dia vale. Eles medem organização e constância: descansar vale o mesmo que treinar, o dia tem um teto, e peso, cargas e calorias não contam. O ranking é opcional, só para maiores de 18 anos, e mostra um apelido sorteado no lugar do nome.",
  conquistas: "Níveis, missões e medalhas ficam em [Conquistas](/evolucao/conquistas), com o que falta para a próxima. Eles valorizam a constância, inclusive os dias de descanso, e nada ali premia peso ou dieta.",
  relatorio: "O relatório da semana e o do mês ficam em [Evolução › Relatório](/evolucao/relatorio), com comparação e PDF para guardar ou enviar. Se quiser o resumo aqui, pergunte **como foi minha semana?** ou **como foi meu mês?**",
  metas: "Suas metas ficam em [Evolução › Metas](/evolucao/metas). Lá você cria, atualiza e conclui.",
  recordes: "Suas melhores marcas ficam em [Evolução › Recordes](/evolucao/recordes). Para um exercício, pergunte **qual meu recorde no supino?**",
  historico: "Todos os treinos feitos ficam em [Treino › Histórico](/treino/historico). Se quiser ver aqui, pergunte **como foi meu último treino?**",
  fichas: "Suas fichas ficam em [Treino › Fichas](/treino/fichas): dá para criar, editar, importar e arquivar.",
  receitas: "As receitas ficam em [Alimentação › Receitas](/nutricao/receitas), com busca e filtros.",
  lembretes: "Os lembretes ficam em [Ajustes › Lembretes](/ajustes/lembretes): escolha quais quer e em que horários.",
  ajustes: "Seu perfil, a aparência e a conta ficam em [Ajustes](/ajustes).",
  aparencia: "Em [Ajustes › Aparência](/ajustes#aparencia) você escolhe o tema claro, o escuro ou o automático, que acompanha o aparelho.",
  plano: `O app é gratuito hoje e não faz nenhuma cobrança. O Premium está previsto por ${PREMIUM_PRICE_LABEL}, ainda não é vendido, e o que é gratuito hoje continua gratuito.`,
};
/** Onde fica uma tela do app. O caminho até os planos só entra com a vitrine visível: o painel pode escondê-la. */
export async function screenInfo(screen: ScreenKey): Promise<string> {
  const showcase = screen === "plano" && (await isEnabled("monetizacao"));
  return showcase ? `${SCREEN.plano} Veja em [Ajustes › Seu plano](/ajustes#plano).` : SCREEN[screen];
}

/** Passo a passo da Central de ajuda, ou o que dá para perguntar. */
export function help(slug: string | null, contact: boolean): string {
  if (contact) return "Para falar com a equipe, abra [Ajuda › Nova solicitação](/ajuda/contato) e conte o que aconteceu: a resposta chega na própria [Ajuda](/ajuda) e nas notificações do app.";
  const article = slug ? helpArticle(slug) : undefined;
  if (!article) {
    return [
      "Posso ajudar com:",
      "",
      "- **Treino:** “qual é meu treino de hoje?”, “como faço prancha?”, “exercícios para costas”",
      "- **Comida:** “o que posso comer agora?”, “o que faço com ovo e tomate?”, “adiciona leite na lista”",
      "- **Rotina:** “o que tenho amanhã?”, “me lembra de pagar a conta sexta às 10h”, “organizar meu dia”",
      "- **Você:** “como foi minha semana?”, “lembre que eu prefiro treinar de manhã”",
      "- **O app:** “como importo minha ficha?”, “como ativo as notificações?”",
      "",
      "O passo a passo de cada função está na [Central de ajuda](/ajuda).",
    ].join("\n");
  }
  return [
    `**${article.title}**`,
    "",
    ...article.steps.map((step, i) => `${i + 1}. ${step}`),
    ...(article.tips?.length ? ["", `**Dica:** ${article.tips[0]}`] : []),
    "",
    `${article.action ? `Ir para a tela: [${article.action.label}](${article.action.href}). ` : ""}Mais em [Ajuda](/ajuda/${article.slug}).`,
  ].join("\n");
}

export function guidance(ctx: ToolContext, about: GuidanceTopic): string {
  const minor = isMinorOrUnknown(ctx.age);
  switch (about) {
    case "doente":
      return [
        "Melhor não treinar hoje: com febre, tontura, falta de ar ou mal-estar no corpo todo, o treino atrapalha a recuperação e pode ser arriscado.",
        "",
        "- Descanse, beba água e coma o que conseguir.",
        `- ${minor ? "**Avise um responsável** e, se" : "Se"} piorar, não melhorar em um ou dois dias ou aparecer falta de ar, dor no peito ou desmaio, procure atendimento médico. Em emergência, ligue 192 (SAMU).`,
        "- Volte aos poucos, com um treino mais leve, quando estiver bem.",
        "",
        "Quer que eu marque o descanso na agenda? Diga **marcar descanso hoje**.",
      ].join("\n");
    case "triste":
      return [
        "Sinto muito que você esteja se sentindo assim. Não precisa resolver tudo hoje.",
        "",
        `- **Conversar ajuda:** procure ${minor ? "alguém de confiança, como um responsável, um familiar ou um professor" : "alguém de confiança"}.`,
        "- **Pegue leve:** uma caminhada curta, respirar devagar por alguns minutos ou só descansar já valem.",
        "- **Se estiver pesado ou durar dias,** um psicólogo ou médico pode ajudar. O CVV atende 24 horas, de graça, pelo telefone 188.",
        "",
        "Se quiser, eu alivio a sua rotina: diga **o que falta fazer hoje?** ou **marcar descanso**.",
      ].join("\n");
    case "aquecer":
      return [
        "Um aquecimento simples, de 5 a 10 minutos:",
        "",
        "- **Movimento leve:** caminhada, bicicleta ou polichinelo sem pressa, até o corpo esquentar.",
        "- **Mobilidade** das articulações que você vai usar: ombros, quadril, tornozelos.",
        "- **Uma ou duas séries leves** do primeiro exercício, antes da carga do treino.",
        "",
        "Alongamento parado funciona melhor depois do treino ou em outro horário. Há sequências guiadas em [Mobilidade](/recuperacao/mobilidade).",
      ].join("\n");
    case "equipamento":
      return "Sem problema: marque o que você tem em [Ajustes › Rotina](/ajustes#rotina) e eu passo a sugerir só o que dá para fazer. Para trocar um exercício, diga por exemplo **o que substitui supino?**; para um treino novo, **monte uma ficha de treino para mim**.";
    case "trocar-exercicio":
      return "Qual exercício você quer trocar? Diga, por exemplo, **o que substitui supino?** e eu mostro opções parecidas com o que você tem. Para mudar de vez, edite a ficha em [Treino › Fichas](/treino/fichas).";
    case "frequencia":
      return [
        "Dá para se mexer todos os dias, mas o corpo precisa de pausa para ficar mais forte:",
        "",
        "- Deixe **cerca de 48 horas** antes de treinar pesado o mesmo grupo muscular.",
        `- Reserve **${minor ? "pelo menos dois dias" : "um ou dois dias"} por semana** para descanso ou algo leve, como caminhada e [mobilidade](/recuperacao/mobilidade).`,
        "- Sono ruim, dor que não passa ou queda de rendimento são sinais para diminuir.",
        "",
        "Se tiver alguma condição de saúde, siga a orientação do seu médico ou profissional de educação física.",
      ].join("\n");
    case "cardapio":
      return `O app monta um plano para a semana em [Alimentação](/nutricao), já sem o que você não pode comer${minor ? ", com comida suficiente e variada" : ""}. Depois você troca o que quiser e manda o que falta para a lista de compras. Para uma dieta feita para você, o caminho é um nutricionista. Se preferir ideias para agora, diga **o que posso comer?**`;
    case "tirar-da-lista":
      return "Eu não apago o que já está nas suas listas. Em [Compras](/nutricao/compras) você risca ou exclui com um toque, e em [Geladeira](/nutricao/geladeira) tira o que acabou.";
    case "emagrecer":
      return [
        "Mudanças graduais funcionam melhor e duram mais. O que costuma ajudar:",
        "",
        "- **Comer bem, sem pular refeições:** verduras, legumes, frutas, feijão, uma fonte de proteína e comida de verdade na maior parte do tempo.",
        "- **Movimento frequente:** seus treinos e caminhadas nos outros dias.",
        "- **Sono e água em dia:** dormir pouco aumenta a fome.",
        "",
        "Evite dietas muito restritivas. Para uma meta de peso, o ideal é um acompanhamento com nutricionista e médico. Posso ajudar com as [refeições da semana](/nutricao) ou com uma ficha: diga **monte uma ficha de treino para mim**.",
      ].join("\n");
    case "massa":
      return [
        "Para ganhar força e massa, o que mais conta:",
        "",
        "- **Treinar com regularidade** e aumentar a carga aos poucos, sem perder a técnica.",
        "- **Comer o suficiente**, com uma fonte de proteína em cada refeição (ovos, feijão, frango, peixe, leite).",
        "- **Dormir bem:** é no descanso que o músculo se recupera.",
        "",
        `${minor ? "Na sua idade, o corpo já está em crescimento: não precisa de suplementos. " : "Antes de usar suplementos, converse com um nutricionista. "}Quer uma ficha para o seu nível? Diga **monte uma ficha de treino para mim**.`,
      ].join("\n");
    case "culpa":
      return "Uma refeição a mais não estraga nada, e comida não precisa ser compensada: é só seguir com a próxima refeição normalmente. Se a culpa ao comer aparece muito ou pesa no seu dia, vale conversar com um nutricionista ou psicólogo; o CVV também atende 24 horas pelo 188.";
    case "registrar-comida":
      return "Para guardar o que você comeu, registre em [Alimentação › Diário](/nutricao/diario): dá para buscar o alimento, tirar uma foto ou usar os recentes. Depois é só me perguntar **o que eu comi hoje?**";
    case "suplementos":
      return minor
        ? "Na sua idade, suplementos (whey, creatina, cafeína, pré-treino) só com orientação de médico ou nutricionista, junto com um responsável. Comida de verdade, sono e treino bem feito já dão conta do recado. Quer ideias? Pergunte **o que comer depois do treino?**"
        : [
            "Eu não indico suplemento nem dose: isso depende da sua saúde, dos seus exames e do que você já come.",
            "",
            "- Para a maioria das pessoas, comida variada, sono e treino regular vêm antes.",
            "- Converse com um **nutricionista ou médico**, principalmente se tiver problema nos rins, no fígado ou no coração, pressão alta, gravidez ou remédio de uso contínuo.",
            "- Confira se o produto é regularizado pela Anvisa e desconfie de promessas rápidas.",
            "",
            "Quer ideias com comida? Pergunte **o que comer depois do treino?**",
          ].join("\n");
    case "remedio":
      return `Não posso dizer qual remédio tomar, a dose nem se combina com outro: isso é com o médico ou o farmacêutico, que conhecem a sua saúde.${minor ? " Fale com um responsável antes de tomar qualquer coisa." : ""}\n\nSe sentir dor forte, alergia ou mal-estar, procure atendimento; em emergência, ligue 192 (SAMU). Se já tem uma receita, eu ajudo a não esquecer: diga **me lembra de tomar o remédio todo dia às 8h**.`;
    case "alcool":
      return minor
        ? "Bebida alcoólica não é para menores de 18 anos: além de proibida, faz mal ao corpo que ainda está em crescimento, ao sono e ao treino. Se alguém estiver insistindo, ou se isso já está acontecendo, converse com um adulto de confiança."
        : "Bebida alcoólica atrapalha o sono, a hidratação e a recuperação do treino, e não existe quantidade sem risco. Se for beber: coma antes, intercale com água, não treine pesado no mesmo dia e nunca dirija. Quem toma remédio, está grávida ou tem uma condição de saúde não deve beber sem falar com o médico. Se estiver difícil diminuir, o SUS atende de graça na unidade de saúde.";
    case "cafeina":
      return `Café, energético, chá-mate e refrigerante de cola têm cafeína, que pode atrapalhar o sono por muitas horas. Prefira até o começo da tarde e troque por água ou chá de ervas à noite.${minor ? " Energético não é recomendado na sua idade." : ""}\n\nSe sentir palpitação, tremor ou ansiedade, diminua e converse com um médico. Pela sua rotina, você dorme às **${ctx.profile.sleepTime}**.`;
    case "sem-fome":
      return `Tudo bem, não precisa forçar um prato grande. Algo leve costuma cair melhor: uma fruta, iogurte, vitamina ou sopa, e água ao longo do dia. Evite treinar pesado sem ter comido.\n\nSe a falta de fome durar mais de alguns dias, vier com mal-estar ou preocupação com o corpo, ${minor ? "conte a um responsável e procure" : "procure"} um médico ou nutricionista.`;
    case "ajustar-carga":
      return [
        "Dá para ajustar sem perder o treino:",
        "",
        "- **Pesado demais:** diminua a carga até completar todas as repetições com boa técnica, ou faça uma série a menos nesta semana.",
        minor
          ? "- **Leve demais:** mostre ao seu professor antes de mudar. Na sua idade, aumentar peso não é meta: técnica, descanso e orientação vêm primeiro."
          : "- **Leve demais:** quando completar todas as repetições com boa técnica e ainda sobrar fôlego, por dois treinos seguidos, suba um pouco a carga ou as repetições.",
        "- **Dor** não é sinal de treino bom: pare o exercício e procure orientação.",
        "",
        "Durante o [treino](/treino) você muda a carga e as repetições de cada série; para mudar de vez, edite em [Treino › Fichas](/treino/fichas). Se a ficha é de um instrutor, avise quem montou.",
      ].join("\n");
    case "trocar-ficha":
      return "Para trocar de ficha você pode **criar uma nova** (diga **monte uma ficha de treino para mim**), **importar** a do seu instrutor em [Importar ficha](/treino/importar) ou **editar** a atual em [Treino › Fichas](/treino/fichas). A antiga continua lá até você arquivar, e o histórico não se perde.";
    case "gestante":
      return [
        "Na gravidez, no pós-parto e na amamentação, **só treine com a liberação de quem faz o seu acompanhamento** (obstetra ou equipe do pré-natal). As fichas e as sugestões do app não são feitas para esse período.",
        "",
        "- Se já houver liberação, mostre a ficha a um profissional de educação física e adapte os exercícios.",
        "- **Pare e procure atendimento** em caso de sangramento, dor na barriga, perda de líquido, tontura, falta de ar ou contrações. Em emergência, ligue 192 (SAMU).",
        ...(minor ? ["- Se ainda não contou a ninguém, procure alguém de confiança e uma unidade de saúde: o atendimento é de graça e respeita a sua privacidade."] : []),
        "",
        "Se quiser liberar a agenda, diga **marcar descanso hoje**.",
      ].join("\n");
    case "condicao":
      return [
        "Muita gente treina com uma condição de saúde, mas **quem libera e define os limites é o seu médico**. O app não avalia isso.",
        "",
        "- Antes de começar ou voltar, converse com o médico que acompanha você e pergunte o que evitar.",
        "- Mostre a liberação a um profissional de educação física e comece leve.",
        `- **Pare na hora** se sentir dor no peito, falta de ar fora do normal, tontura ou palpitação, e procure atendimento. Em emergência, ligue 192 (SAMU).${minor ? " Avise um responsável." : ""}`,
        "",
        "Se já tiver as orientações, posso guardar: diga, por exemplo, **lembre que eu não posso fazer salto**.",
      ].join("\n");
    case "menstruacao":
      return [
        "Pode treinar se você estiver se sentindo bem: movimento leve até ajuda algumas pessoas com o desconforto.",
        "",
        "- Nos dias mais difíceis, diminua a carga, troque por caminhada ou [mobilidade](/recuperacao/mobilidade), ou descanse sem culpa.",
        "- Beba água e não pule refeições.",
        `- Dor que impede suas atividades, sangramento muito forte ou ciclo que sumiu merecem consulta${minor ? "; conte também a alguém de confiança" : ""}.`,
        "",
        "Se preferir parar hoje, diga **marcar descanso hoje**.",
      ].join("\n");
    case "pouco-tempo":
      return [
        "Com pouco tempo ainda vale a pena. Da sua ficha de hoje:",
        "",
        "- Aqueça por 3 minutos e faça **os três primeiros exercícios**, que são os principais.",
        "- Fique em **duas ou três séries** de cada um, sem pressa na execução.",
        "- O resto pode ficar para outro dia: no [treino](/treino) você conclui com o que fez.",
        "",
        "Para uma ficha mais curta de vez, diga **monte uma ficha de treino para mim** ou mude a duração em [Ajustes › Rotina](/ajustes#rotina).",
      ].join("\n");
    case "series":
      return [
        "Siga o que está na sua ficha: ela mostra séries, repetições e descanso de cada exercício. Como referência geral:",
        "",
        "- **Séries:** 2 a 4 por exercício.",
        "- **Repetições:** 8 a 15, terminando com vontade de fazer mais uma ou duas.",
        "- **Descanso:** 60 a 90 segundos; até 2 ou 3 minutos nos exercícios mais pesados, como agachamento.",
        "- **Carga:** a que deixa você completar tudo com boa técnica.",
        "",
        "Se quiser ver um exercício, pergunte, por exemplo, **quantas repetições faço no supino?** O cronômetro de descanso aparece sozinho no [treino](/treino).",
      ].join("\n");
    case "faltei":
      return `Acontece, e uma falta não apaga o que você já fez. Não precisa compensar nem dobrar o treino: siga com o próximo da ficha.${ctx.profile.gymDays.length ? " Se passou mais de duas semanas sem treinar, volte com menos carga na primeira semana." : ""}\n\nPergunte **quando é meu próximo treino?** Se os dias não estão funcionando, diga, por exemplo, **quero treinar terça e quinta às 18h**.`;
    case "mudar-horario":
      return "Os horários de acordar, dormir, refeições e treino ficam em [Ajustes › Rotina](/ajustes#rotina). Quando você muda lá, as sugestões, a agenda e os lembretes acompanham.";
    case "despertador":
      return "O app não toca despertador: use o alarme do celular para acordar. Eu posso mandar **lembretes** de sono, treino, água e refeições: ligue em [Lembretes](/ajustes/lembretes). Para um horário só, diga por exemplo **me lembra de ligar para a Ana amanhã às 9h**.";
    case "registrar-agua":
      return "Boa! Registre em [Água](/nutricao/agua) com um toque no copo ou na garrafa. Depois é só me perguntar **quanto falta de água hoje?**";
  }
}
