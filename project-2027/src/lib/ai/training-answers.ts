import "server-only";
import { getExerciseDays } from "@/lib/data/evolution";
import { getDoneSessions, getExerciseOptions, getLoggedExercises, getPreviousPlanSession, getRecentExerciseSessions, getRecentSessions, getSessionDetail, getSessionsBetween, getStrengthBests, type SessionListItem } from "@/lib/data/training";
import { getFirstTrainingDay, getLastSession, getMonthlySessions, getMuscleWork, getStartHours, getTrainingTotals } from "@/lib/data/training-history";
import { capitalize, diffDays, formatDateBr, formatMonthYear, weekdayLong } from "@/lib/dates";
import { plural } from "@/lib/plural";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { isTimedSet } from "@/lib/training/completion";
import { byWeekday, changeDetail, changesWithin, favoriteDays, plateausOf, RANGES, rangeOf, trendsOf, type Change } from "@/lib/training/evolution";
import { MUSCLE_GROUP_LABEL, type MuscleGroup } from "@/lib/training/exercise-library";
import { compareWithLast, setsText } from "@/lib/training/live";
import { formatRecord, parseStoredRecords, RECORD_LABEL } from "@/lib/training/records";
import { br, fmt, hours, list, when } from "./answers";
import type { HistoryAsk, NumberOf } from "./history-ask";
import { lastOf, sinceEver, type PastSpan } from "./past-span";
import { safeText } from "./recall";
import { exerciseStory, findDone, insideSpan } from "./training-facts";
import type { ToolContext } from "./types";

/**
 * Respostas sobre os treinos que a pessoa já fez. Só com o que está registrado: sem dado, o texto
 * diz que não há. Menores de 18 anos veem os mesmos números, sem incentivo a aumentar carga.
 */
type AskOf<T extends HistoryAsk["do"]> = Extract<HistoryAsk, { do: T }>;

const EMPTY = "Ainda não há treinos concluídos. Quando você terminar o primeiro em [Treino](/treino), eu passo a acompanhar a sua evolução.";
const MINOR_NOTE = "Aumentar peso não é meta: técnica, descanso e a orientação de um profissional vêm primeiro.";
const SWING_NOTE = "Oscilar é normal: sono, descanso e pausas contam.";

/** "22/12"; de outro ano, com o ano. */
const on = (date: string, today: string) => (date.slice(0, 4) === today.slice(0, 4) ? br(date) : formatDateBr(date));

/** "hoje", "ontem", "há 5 dias", "há 3 semanas", "há 4 meses". */
function ago(date: string, today: string): string {
  const days = diffDays(date, today);
  if (days <= 1) return when(date, today);
  if (days < 14) return `há ${days} dias`;
  return days < 60 ? `há ${Math.floor(days / 7)} semanas` : `há ${Math.floor(days / 30)} meses`;
}

const noneIn = (span: PastSpan, first: string | null, today: string) =>
  first === null ? EMPTY : `Não há treinos registrados ${span.text}.${span.start && first > span.end ? ` O primeiro é de ${on(first, today)}.` : ""} Veja todos no [histórico](/treino/historico).`;

/** O menor recorte da tela de evolução que mostra desde `start`. */
function chartRange(start: string, today: string): string {
  const range = RANGES.find((r) => r.key === "tudo" || rangeOf(r.key, today, null).start <= start)!;
  return range.key === RANGES[0].key ? "" : `&periodo=${range.key}`;
}

const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), 1)}%`;

/* ------------------------------ Um exercício ------------------------------ */

/** "evoluí no supino?"; null quando o nome não é de nenhum exercício conhecido. */
export async function exerciseProgress(ctx: ToolContext, ask: AskOf<"evolucao-exercicio">): Promise<string | null> {
  const { today } = ctx;
  const story = await exerciseStory(ctx.userId, today, ask.exercise, ask.span);
  if (!("found" in story)) {
    if (!story.known) return null;
    return `Ainda não há séries registradas de **${story.known}**. Marque as séries durante o [treino](/treino): com dois treinos, eu já consigo comparar.`;
  }
  const { found, all, within, change, plateau } = story;
  const minor = isMinorOrUnknown(ctx.age);
  const link = `[Ver o gráfico](/treino/evolucao?e=${found.id}${chartRange(within[0]?.date ?? all[0]!.date, today)})`;
  const recent = (await getRecentExerciseSessions(ctx.userId, [found.id], 2)).get(found.id) ?? [];
  const setsOf = (s: (typeof recent)[number]) => setsText(s.sets, s.sets.some((x) => Boolean(x.durationSec) && !x.reps)) || plural(s.sets.length, "série", "séries");
  const last = recent[0] ? `${on(recent[0].date, today)}: ${setsOf(recent[0])}` : null;
  if (!within.length) return [`Não há registro de **${found.name}** ${ask.span!.text}.${last ? ` A última vez foi em ${last}.` : ""}`, "", link].join("\n");

  const lines = [`**${found.name}**${ask.span ? ` · ${ask.span.text}` : ` · desde ${on(within[0]!.date, today)}`}`, ""];
  if (!change) {
    lines.push(`Só há **um treino** com ele ${ask.span ? "nesse período" : "até agora"}, em ${on(within[0]!.date, today)}${within[0]!.bestLoad ? `, com até ${fmt(within[0]!.bestLoad, 1)} kg` : ""}. Com mais um, já dá para comparar.`);
  } else if (minor) {
    lines.push(`Do primeiro ao último treino do período. ${changeDetail(change)}.`);
  } else if (change.percent > 0) {
    lines.push(`Você evoluiu **${fmt(change.percent, 1)}%**. ${changeDetail(change)}.`);
  } else if (change.percent < 0) {
    lines.push(`A marca do último treino está **${fmt(-change.percent, 1)}% abaixo** da do primeiro. ${changeDetail(change)}. ${SWING_NOTE}`);
  } else {
    lines.push(`A marca do último treino é **igual** à do primeiro. ${changeDetail(change)}.`);
  }
  lines.push("");
  const loads = trendsOf(within)[0]?.loads ?? [];
  if (loads.length > 1) {
    const [first, end] = [loads[0]!, loads.at(-1)!];
    const top = loads.reduce((a, b) => (b.value > a.value ? b : a));
    lines.push(`- **Carga:** ${fmt(first.value, 1)} kg em ${on(first.date, today)} → ${fmt(end.value, 1)} kg em ${on(end.date, today)}${top.value > end.value ? ` (a maior foi ${fmt(top.value, 1)} kg, em ${on(top.date, today)})` : ""}`);
  }
  lines.push(`- **Treinos com ele:** ${within.length} (${plural(within.reduce((a, r) => a + r.sets, 0), "série", "séries")})`);
  if (last && all.length > 1) lines.push(`- **Última vez,** ${last}${recent[1] && (!ask.span || ask.span.end === today) ? `; antes, em ${on(recent[1].date, today)}: ${setsOf(recent[1])}` : ""}`);
  if (plateau && !minor && (!ask.span || ask.span.end === today)) lines.push("", `A melhor marca é de ${on(plateau.since, today)}: nos ${plateau.sessions} treinos depois dela, ainda não passou disso. É comum; descanso, sono e técnica ajudam.`);
  if (minor && loads.length) lines.push("", MINOR_NOTE);
  if (found.others.length && !ask.span) lines.push("", `Você também faz ${list(found.others)}: pergunte pelo nome para ver.`);
  lines.push("", link);
  return lines.join("\n");
}

/** O nome citado não é de nenhum exercício conhecido: mostra os que a pessoa mais faz. */
export async function unknownExercise(ctx: ToolContext, said: string): Promise<string> {
  const logged = [...(await getLoggedExercises(ctx.userId))].sort((a, b) => b.sessions - a.sessions).slice(0, 3);
  return `Não encontrei “${safeText(said)}” entre os exercícios que você registrou.${logged.length ? ` Os que você mais faz são ${list(logged.map((e) => `**${e.name}**`))}.` : ""} Veja todos em [Treino › Evolução](/treino/evolucao).`;
}

/* ------------------------------ Todas as marcas ------------------------------ */

const LAST_WEEKS = (n: number, today: string): PastSpan => lastOf(n, "semana", today);

/** As 12 semanas da tela de evolução (de segunda a hoje): na conversa e no gráfico, os mesmos números. */
const chartSpan = (today: string): PastSpan => ({ ...LAST_WEEKS(12, today), start: rangeOf(RANGES[0].key, today, null).start });

/** "desde o começo" com a data do primeiro treino (as consultas por dia pedem um começo). */
async function startOfSpan(ctx: ToolContext, span: PastSpan): Promise<string> {
  return span.start ?? (await getFirstTrainingDay(ctx.userId)) ?? ctx.today;
}

const named = (items: Array<{ name: string; percent?: number }>, limit = 3) =>
  `${items.slice(0, limit).map((i) => (i.percent ? `${i.name} (${signed(i.percent)})` : i.name)).join(", ")}${items.length > limit ? ` e mais ${items.length - limit}` : ""}`;

/** "onde mais evoluí?", "estou estagnado?", "minhas cargas estão subindo?". */
export async function performance(ctx: ToolContext, ask: AskOf<"desempenho">): Promise<string> {
  const { today } = ctx;
  const minor = isMinorOrUnknown(ctx.age);
  const span = ask.span ?? (ask.focus === "parado" ? lastOf(6, "mes", today) : chartSpan(today));
  const start = await startOfSpan(ctx, span);
  const [rows, pool] = await Promise.all([getExerciseDays(ctx.userId, start, span.end), ask.group ? getExerciseOptions(ctx.userId) : null]);
  const groupOf = pool && new Map(pool.map((e) => [e.id, e.muscleGroup]));
  const trends = trendsOf(groupOf ? rows.filter((r) => groupOf.get(r.exerciseId) === ask.group) : rows);
  const about = ask.group ? ` (${MUSCLE_GROUP_LABEL[ask.group].toLowerCase()})` : "";
  const link = `[Ver os gráficos](/treino/evolucao${chartRange(start, today).replace("&", "?")})`;
  if (!trends.length) {
    if (rows.length && ask.group) return `Não há séries de **${MUSCLE_GROUP_LABEL[ask.group].toLowerCase()}** registradas ${span.text}.`;
    return noneIn(span, await getFirstTrainingDay(ctx.userId), today);
  }
  const changes = changesWithin(trends).sort((a, b) => b.percent - a.percent);
  if (!changes.length) return `Ainda não dá para comparar${about}: repita um exercício em pelo menos dois treinos e eu mostro como a sua marca muda.\n\n${link}`;
  const [up, same, down] = [changes.filter((c) => c.percent > 0), changes.filter((c) => c.percent === 0), changes.filter((c) => c.percent < 0).reverse()];
  // Lista numerada: "como faz o primeiro?" continua a conversa.
  const line = (c: Change, i: number) => `${i + 1}. **${c.name}** · ${signed(c.percent)} · ${changeDetail(c)}`;
  const end = ["", link];

  if (ask.focus === "parado") {
    const stuck = plateausOf(trends, today).sort((a, b) => a.since.localeCompare(b.since));
    if (!stuck.length) return [`Nenhum exercício parado${about}. Eu considero parado quando a melhor marca tem mais de 3 semanas e já houve pelo menos 3 treinos depois dela.`, ...(up.length ? ["", `Subindo ${span.text}: ${named(up)}.`] : []), ...end].join("\n");
    return [
      `**${stuck.length === 1 ? "Um exercício continua" : `${stuck.length} exercícios continuam`} na mesma marca${about}:**`,
      "",
      ...stuck.slice(0, 6).map((p, i) => `${i + 1}. **${p.name}** · melhor marca em ${on(p.since, today)}, com ${p.sessions} treinos depois dela`),
      "",
      minor ? `Ficar na mesma carga é normal. ${MINOR_NOTE}` : "Isso é comum. Sono, descanso e técnica ajudam; para mudar a ficha, fale com quem orienta o seu treino.",
      ...end,
    ].join("\n");
  }
  if (ask.focus === "caiu") {
    if (!down.length) return [`Nenhuma marca caiu ${span.text}${about}: ${[...(up.length ? [plural(up.length, "exercício subiu", "exercícios subiram")] : []), ...(same.length ? [plural(same.length, "ficou igual", "ficaram iguais")] : [])].join(" e ")}.`, ...end].join("\n");
    return [`**Abaixo da marca do começo do período${about}, ${span.text}:**`, "", ...down.slice(0, 5).map(line), "", SWING_NOTE, ...end].join("\n");
  }
  if (ask.focus === "subiu") {
    if (!up.length) return [`Nenhum exercício passou da marca do começo do período ${span.text}${about}. ${same.length ? `Iguais: ${named(same)}. ` : ""}${SWING_NOTE}`, ...end].join("\n");
    return [`**Onde a sua marca mais subiu ${span.text}${about}:**`, "", ...up.slice(0, 5).map(line), ...(minor ? ["", MINOR_NOTE] : []), ...end].join("\n");
  }
  return [
    `**${capitalize(span.text)}**${about}, do primeiro ao último treino de cada exercício:`,
    "",
    ...(up.length ? [`- **${up.length} ${up.length === 1 ? "subiu" : "subiram"}:** ${named(up)}`] : []),
    ...(same.length ? [`- **${same.length} ${same.length === 1 ? "igual" : "iguais"}:** ${named(same)}`] : []),
    ...(down.length ? [`- **${down.length} abaixo:** ${named(down)}`] : []),
    "",
    minor ? MINOR_NOTE : down.length > up.length ? SWING_NOTE : "Quer detalhes? Pergunte, por exemplo, **onde estou parado?**",
    ...end,
  ].join("\n");
}

/* ----------------------------------- Totais ----------------------------------- */

const DEFAULT_SPAN: Record<NumberOf, (today: string) => PastSpan> = {
  treinos: (t) => LAST_WEEKS(4, t),
  series: (t) => LAST_WEEKS(4, t),
  repeticoes: (t) => LAST_WEEKS(4, t),
  volume: (t) => LAST_WEEKS(4, t),
  tempo: (t) => LAST_WEEKS(4, t),
  exercicios: chartSpan,
};

/** "quantos treinos fiz este ano?", "quanto peso levantei?", "quanto dura meu treino?". */
export async function trainingNumbers(ctx: ToolContext, ask: AskOf<"numeros">): Promise<string> {
  const { today } = ctx;
  if (ask.byMonth) return busiestMonth(ctx, ask.span);
  const span = ask.span ?? DEFAULT_SPAN[ask.of](today);
  if (ask.of === "exercicios") return mostDone(ctx, span);
  const first = await getFirstTrainingDay(ctx.userId);
  if (first === null) return EMPTY;
  // Só compara com o período anterior quando a pessoa já treinava no começo dele.
  const before = span.before && first <= span.before.start ? span.before : null;
  const [now, then] = await getTrainingTotals(ctx.userId, before ? [span, before] : [span]);
  if (!now!.sessions) return noneIn(span, first, today);
  const weeks = (diffDays(span.start && span.start > first ? span.start : first, span.end) + 1) / 7;
  const pace = weeks >= 2 ? `, cerca de ${fmt(now!.sessions / weeks, 1)} por semana` : "";
  const minutes = Math.round(now!.seconds / 60);
  const each = now!.timed ? Math.round(minutes / now!.timed) : 0;
  const versus = (a: number, b: number | undefined, text: (v: number) => string) => (before && b !== undefined ? ` ${capitalize(before.text)}, ${a === b ? "foi o mesmo" : `${b === 1 ? "foi" : "foram"} ${text(b)}`}.` : "");
  const report = span.report ? `[Relatório do período](/evolucao/relatorio?${span.report})` : "[Evolução dos treinos](/treino/evolucao)";
  const Text = capitalize(span.text);
  const body = ((): string => {
    switch (ask.of) {
      case "series":
        return `${Text}, você fez **${plural(now!.sets, "série", "séries")}** em ${plural(now!.sessions, "treino", "treinos")}.${versus(now!.sets, then?.sets, (v) => fmt(v))}`;
      case "repeticoes":
        return `${Text}, você fez **${fmt(now!.reps)} repetições** em ${plural(now!.sets, "série", "séries")} e ${plural(now!.sessions, "treino", "treinos")}.${versus(now!.reps, then?.reps, (v) => fmt(v))}`;
      case "volume":
        return now!.volumeKg
          ? `${Text}, você somou **${fmt(now!.volumeKg)} kg** (carga × repetições de todas as séries) em ${plural(now!.sessions, "treino", "treinos")}.${versus(now!.volumeKg, then?.volumeKg, (v) => `${fmt(v)} kg`)}`
          : `${Text}, você fez ${plural(now!.sessions, "treino", "treinos")}, sem carga registrada: não há volume para somar.`;
      case "tempo":
        return minutes
          ? `${Text}, foram **${hours(minutes)}** de treino, em ${plural(now!.sessions, "treino", "treinos")}: cerca de **${hours(each)}** cada um.${versus(minutes, then && Math.round(then.seconds / 60), hours)}`
          : `${Text}, você fez ${plural(now!.sessions, "treino", "treinos")}, sem duração registrada.`;
      default: {
        const extra = [plural(now!.sets, "série", "séries"), `${fmt(now!.reps)} repetições`, ...(minutes ? [`${hours(minutes)} de treino`] : [])];
        const planned = ask.span ? "" : ` Sua rotina prevê ${plural(ctx.profile.gymDays.length, "dia", "dias")} por semana.`;
        return `${Text}, você fez **${plural(now!.sessions, "treino", "treinos")}**${pace}.${versus(now!.sessions, then?.sessions, (v) => String(v))}${planned}\n\nForam ${list(extra)}.`;
      }
    }
  })();
  const since = span.start === null ? ` O primeiro foi em ${on(first, today)}.` : "";
  return `${body}${since}\n\n${report}`;
}

async function busiestMonth(ctx: ToolContext, asked: PastSpan | null): Promise<string> {
  const span = asked ?? sinceEver(ctx.today);
  const months = await getMonthlySessions(ctx.userId, span);
  if (!months.length) return noneIn(span, await getFirstTrainingDay(ctx.userId), ctx.today);
  const name = (m: string) => formatMonthYear(`${m}-01`);
  const best = Math.max(...months.map((m) => m.sessions));
  const top = months.filter((m) => m.sessions === best);
  const lines = [`${top.length === 1 ? "O mês em que você mais treinou foi" : "Os meses em que você mais treinou foram"} **${list(top.map((m) => name(m.month)))}**, com ${plural(best, "treino", "treinos")}${top.length > 1 ? " cada" : ""}.`];
  if (months.length > 1) lines.push("", ...months.slice(-6).reverse().map((m) => `- ${capitalize(name(m.month))}: ${m.sessions}${m.month === ctx.today.slice(0, 7) ? " até agora" : ""}`));
  return [...lines, "", "[Ver no relatório do ano](/evolucao/relatorio?periodo=ano)"].join("\n");
}

async function mostDone(ctx: ToolContext, span: PastSpan): Promise<string> {
  const trends = trendsOf(await getExerciseDays(ctx.userId, await startOfSpan(ctx, span), span.end)).sort((a, b) => b.sessions - a.sessions || b.sets - a.sets);
  if (!trends.length) return noneIn(span, await getFirstTrainingDay(ctx.userId), ctx.today);
  return [
    `**Os exercícios que você mais fez ${span.text}:**`,
    "",
    ...trends.slice(0, 5).map((t, i) => `${i + 1}. **${t.name}** · ${plural(t.sessions, "treino", "treinos")}, ${plural(t.sets, "série", "séries")}`),
    "",
    `Quer ver a evolução de um deles? Pergunte, por exemplo, **evoluí em ${trends[0]!.name.toLowerCase()}?**`,
  ].join("\n");
}

/* ------------------------------ Grupos musculares ------------------------------ */

/** Os grupos que uma rotina de força costuma cobrir (cardio e mobilidade só entram quando a pessoa pergunta). */
const MAIN_GROUPS: MuscleGroup[] = ["pernas", "gluteos", "costas", "peito", "ombros", "bracos", "core"];
const groupName = (g: string) => MUSCLE_GROUP_LABEL[g as MuscleGroup] ?? capitalize(g);

/** "qual músculo eu mais treino?", "treino pouca perna?". */
export async function muscleWork(ctx: ToolContext, ask: AskOf<"musculos">): Promise<string> {
  const { today } = ctx;
  const span = ask.span ?? LAST_WEEKS(4, today);
  const first = await getFirstTrainingDay(ctx.userId);
  if (first === null) return EMPTY;
  const before = span.before && first <= span.before.start ? span.before : null;
  const work = await getMuscleWork(ctx.userId, span, before);
  const main = work.filter((w) => (MAIN_GROUPS as string[]).includes(w.group));
  const trained = main.filter((w) => w.sets > 0);
  const ranking = trained.map((w) => `- **${groupName(w.group)}:** ${plural(w.sets, "série", "séries")}`);
  const never = MAIN_GROUPS.filter((g) => !main.some((w) => w.group === g));
  const absent = main.filter((w) => w.sets === 0);

  if (ask.group) {
    const name = groupName(ask.group);
    const w = work.find((x) => x.group === ask.group);
    if (!w) return `Não há séries de **${name.toLowerCase()}** nos seus treinos registrados. Para ver exercícios, pergunte **quais exercícios de ${name.toLowerCase()}?**`;
    if (!w.sets) return `Não há séries de **${name.toLowerCase()}** ${span.text}. A última vez foi em **${on(w.last, today)}** (${ago(w.last, today)}).`;
    const more = trained.filter((x) => x.sets > w.sets).length;
    const tied = trained.some((x) => x.group !== w.group && x.sets === w.sets);
    const known = trained.length > 1 && trained.some((x) => x.group === w.group);
    const share = !known ? "" : more === 0 ? ` É ${tied ? "um dos grupos" : "o grupo"} com mais séries no período.` : trained.every((x) => x.sets >= w.sets) ? ` É ${tied ? "um dos grupos" : "o grupo"} com menos séries entre os que você treinou.` : ` É o ${more + 1}º grupo com mais séries, de ${trained.length}.`;
    return [
      `**${name}** · ${span.text}: **${plural(w.sets, "série", "séries")}** em ${plural(w.sessions, "treino", "treinos")}.${share}${before ? ` ${capitalize(before.text)}, ${w.before === 1 ? "foi 1 série" : `foram ${w.before} séries`}.` : ""}`,
      ...(trained.length > 1 ? ["", ...ranking] : []),
      "",
      `A última vez foi ${when(w.last, today) === br(w.last) ? `em ${on(w.last, today)}` : when(w.last, today)}. Cada exercício conta no músculo principal dele.`,
    ].join("\n");
  }
  if (!trained.length) return noneIn(span, first, today);
  if (ask.focus === "menos") {
    const lines = [
      ...absent.map((w) => `- **${groupName(w.group)}:** nenhuma série; a última vez foi em ${on(w.last, today)}`),
      ...never.map((g) => `- **${groupName(g)}:** nenhuma série registrada até hoje`),
    ];
    const least = trained.at(-1)!;
    if (!lines.length) return [`Você treinou todos os grupos principais ${span.text}. O que teve menos séries foi **${groupName(least.group).toLowerCase()}** (${least.sets}).`, "", ...ranking].join("\n");
    return [`**Sem séries ${span.text}:**`, "", ...lines, "", `Entre os que você treinou, o que teve menos foi **${groupName(least.group).toLowerCase()}** (${plural(least.sets, "série", "séries")}). Cada exercício conta no músculo principal dele.`].join("\n");
  }
  const top = trained.filter((w) => w.sets === trained[0]!.sets).map((w) => groupName(w.group).toLowerCase());
  return [`${top.length === 1 ? "O grupo que você mais treinou" : "Os grupos que você mais treinou"} ${span.text} ${top.length === 1 ? "foi" : "foram"} **${list(top)}**:`, "", ...ranking, "", "Cada exercício conta no músculo principal dele."].join("\n");
}

/* ------------------------------ Treinos um a um ------------------------------ */

/** "há quanto tempo não treino perna?"; null quando o exercício citado não existe. */
export async function lastTime(ctx: ToolContext, ask: AskOf<"ultima-vez">): Promise<string | null> {
  const { today } = ctx;
  const summary = (id: string) => `[Ver esse treino](/treino/resumo/${id})`;
  if (ask.exercise) {
    const { done, known } = await findDone(ctx.userId, ask.exercise);
    if (!done) return known && `Ainda não há séries registradas de **${known}**.`;
    const [session, recent] = await Promise.all([getLastSession(ctx.userId, { exerciseId: done.id }), getRecentExerciseSessions(ctx.userId, [done.id], 1)]);
    const sets = recent.get(done.id)?.[0]?.sets ?? [];
    const text = setsText(sets, sets.some((s) => Boolean(s.durationSec) && !s.reps));
    return session && `A última vez que você fez **${done.name}** foi **${ago(session.date, today)}** (${on(session.date, today)}), no treino **${session.planName}**${text ? `: ${text}` : ""}.\n\n${summary(session.id)}`;
  }
  if (ask.group) {
    const name = MUSCLE_GROUP_LABEL[ask.group].toLowerCase();
    const session = await getLastSession(ctx.userId, { group: ask.group });
    if (!session) return `Não há séries de **${name}** nos seus treinos registrados.`;
    const detail = await getSessionDetail(ctx.userId, session.id);
    const names = [...new Set((detail?.sets ?? []).filter((s) => s.completed && s.exercise.muscleGroup === ask.group).map((s) => s.exercise.name))];
    return `A última vez que você treinou **${name}** foi **${ago(session.date, today)}** (${on(session.date, today)}), no treino **${session.planName}**${names.length ? `: ${list(names.slice(0, 5))}` : ""}.\n\n${summary(session.id)}`;
  }
  const session = await getLastSession(ctx.userId);
  if (!session) return EMPTY;
  const days = diffDays(session.date, today);
  return [
    `Seu último treino foi **${ago(session.date, today)}** (${on(session.date, today)}): **${session.planName}**.${days >= 10 ? " Para voltar, comece mais leve do que parou e aumente aos poucos; se preferir, faça menos séries no primeiro dia." : ""}`,
    "",
    `${summary(session.id)} · Para o de hoje, pergunte **qual é meu treino de hoje?**`,
  ].join("\n");
}

/** O último treino, exercício por exercício, com a vez anterior de cada um. */
export async function compareWorkouts(ctx: ToolContext): Promise<string> {
  const { today } = ctx;
  const last = await getLastSession(ctx.userId);
  const session = last && (await getSessionDetail(ctx.userId, last.id));
  if (!session) return EMPTY;
  const done = session.sets.filter((s) => s.completed);
  const ids = [...new Set(done.map((s) => s.exerciseId))];
  const [previous, lastTimes] = await Promise.all([session.planId ? getPreviousPlanSession(ctx.userId, session.planId, session.startedAt) : null, getRecentExerciseSessions(ctx.userId, ids, 1, session.startedAt)]);
  const link = `[Resumo do treino](/treino/resumo/${session.id})`;
  const lines = ids.flatMap((id) => {
    const sets = done.filter((s) => s.exerciseId === id);
    const before = lastTimes.get(id)?.[0];
    if (!before) return [];
    const timed = sets.some((s) => isTimedSet(s.exercise.measure, s));
    const change = compareWithLast(sets, before.sets, timed);
    return [`- **${sets[0]!.exercise.name}:** ${setsText(sets, timed) || plural(sets.length, "série", "séries")} · antes (${on(before.date, today)}): ${setsText(before.sets, timed) || plural(before.sets.length, "série", "séries")}${change ? ` · **${change.text}**` : ""}`];
  });
  const head = `**${session.planName}**, ${when(session.date, today) === br(session.date) ? `em ${on(session.date, today)}` : when(session.date, today)}`;
  if (!lines.length) return `${head}, é a primeira vez desses exercícios: ainda não há com o que comparar. Na próxima, eu mostro a diferença.\n\n${link}`;
  const [volume, old] = [session.summary.volumeKg, previous?.summary.volumeKg ?? 0];
  const total = previous
    ? `No total: ${plural(session.summary.completedSets, "série", "séries")}${volume ? ` e ${fmt(volume)} kg de volume` : ""}; na vez anterior desta ficha (${on(previous.date, today)}), ${plural(previous.summary.completedSets, "série", "séries")}${old ? ` e ${fmt(old)} kg` : ""}.`
    : `No total: ${plural(session.summary.completedSets, "série", "séries")}${volume ? ` e ${fmt(volume)} kg de volume` : ""}.`;
  return [`${head}, comparado à vez anterior de cada exercício:`, "", ...lines.slice(0, 10), ...(lines.length > 10 ? [`- E mais ${lines.length - 10}.`] : []), "", total, ...(isMinorOrUnknown(ctx.age) ? ["", MINOR_NOTE] : []), "", link].join("\n");
}

const sessionLine = (s: SessionListItem, today: string) =>
  `- **${s.planName}** · ${when(s.date, today) === br(s.date) ? `${on(s.date, today)}, ${weekdayLong(new Date(`${s.date}T12:00:00Z`).getUTCDay()).toLowerCase()}` : when(s.date, today)}${s.durationSec ? ` · ${hours(s.durationSec / 60)}` : ""} · ${plural(s.summary.completedSets, "série", "séries")}`;

/** "mostra meus últimos 3 treinos", "quais treinos fiz em novembro?". */
export async function listWorkouts(ctx: ToolContext, ask: AskOf<"treinos-feitos">): Promise<string> {
  const { today } = ctx;
  const sessions = ask.span ? await getSessionsBetween(ctx.userId, await startOfSpan(ctx, ask.span), ask.span.end) : await getRecentSessions(ctx.userId, ask.count ?? 5);
  if (!sessions.length) return ask.span ? noneIn(ask.span, await getFirstTrainingDay(ctx.userId), today) : EMPTY;
  const shown = sessions.slice(0, ask.count ?? (ask.span ? 10 : 5));
  const head = ask.span ? `**${capitalize(ask.span.text)}: ${plural(sessions.length, "treino", "treinos")}**` : shown.length === 1 ? "**Seu último treino:**" : `**Seus últimos ${shown.length} treinos:**`;
  return [head, "", ...shown.map((s) => sessionLine(s, today)), "", `${sessions.length > shown.length ? `Mostrei ${shown.length}; os outros` : "Os detalhes"} estão no [histórico](/treino/historico).`].join("\n");
}

/** "bati algum recorde este mês?", "quais são meus recordes?". */
export async function trainingRecords(ctx: ToolContext, ask: AskOf<"recordes">): Promise<string> {
  const { today } = ctx;
  const sessions = await getDoneSessions(ctx.userId);
  if (!sessions.length) return EMPTY;
  const all = [...sessions].reverse().flatMap((s) => parseStoredRecords(s.records).map((r) => ({ ...r, date: s.date })));
  const line = (r: (typeof all)[number]) => `- **${r.name}** · ${RECORD_LABEL[r.kind].toLowerCase()}: ${formatRecord(r)}, em ${on(r.date, today)}`;
  const links = "[Recordes](/evolucao/recordes) · [Evolução dos treinos](/treino/evolucao)";
  const note = isMinorOrUnknown(ctx.age) ? ["", MINOR_NOTE] : [];
  if (ask.span) {
    const { span } = ask;
    // O mais recente de cada exercício e tipo já é o maior: cada recorde supera o anterior.
    const inside = all.filter((r) => insideSpan(r.date, span));
    const best = inside.filter((r, i) => inside.findIndex((x) => x.exerciseId === r.exerciseId && x.kind === r.kind) === i);
    if (!best.length) {
      return [`Nenhum recorde registrado ${span.text}.${all[0] ? ` O mais recente foi em **${all[0].name}**, em ${on(all[0].date, today)}: ${formatRecord(all[0])}.` : ""} ${SWING_NOTE}`, "", links].join("\n");
    }
    return [`**${capitalize(span.text)}, você bateu ${plural(inside.length, "recorde", "recordes")}${best.length < inside.length ? ` em ${plural(new Set(best.map((r) => r.exerciseId)).size, "exercício", "exercícios")}` : ""}:**`, "", ...best.slice(0, 8).map(line), ...(best.length > 8 ? [`- E mais ${best.length - 8}.`] : []), ...note, "", links].join("\n");
  }
  const bests = [...(await getStrengthBests(ctx.userId))].sort((a, b) => b.e1rm - a.e1rm).slice(0, 5);
  if (!all.length && !bests.length) return `Ainda não há recordes: eles aparecem quando você supera uma marca sua num exercício já registrado.\n\n${links}`;
  return [
    ...(all[0] ? [`Seu recorde mais recente foi em **${all[0].name}**, ${when(all[0].date, today) === br(all[0].date) ? `em ${on(all[0].date, today)}` : when(all[0].date, today)}: ${formatRecord(all[0])}.`, ""] : []),
    ...(bests.length ? ["**Suas melhores marcas:**", "", ...bests.map((b) => `- **${b.name}:** ${fmt(b.bestLoad, 1)} kg × ${b.reps}, em ${on(b.date, today)}`)] : []),
    ...note,
    "",
    links,
  ].join("\n");
}

/** "que dia eu mais treino?", "que horas costumo treinar?". */
export async function trainingHabits(ctx: ToolContext, ask: AskOf<"dias-preferidos">): Promise<string> {
  const span = LAST_WEEKS(12, ctx.today);
  if (ask.of === "horario") {
    const byHour = await getStartHours(ctx.userId, span, ctx.profile.timezone);
    const total = byHour.reduce((a, h) => a + h.sessions, 0);
    if (total < 3) return `Ainda há poucos treinos ${span.text} para saber o seu horário preferido. Na sua rotina, o treino está marcado para as **${ctx.profile.gymTime}**.`;
    const top = [...byHour].sort((a, b) => b.sessions - a.sessions).slice(0, 2).filter((h) => h.sessions / total >= 0.2);
    const text = (h: number) => `entre ${h} h e ${(h + 1) % 24} h`;
    return `${capitalize(span.text)}, você começou a maioria dos treinos **${list((top.length ? top : byHour.slice(0, 1)).map((h) => `${text(h.hour)} (${h.sessions} de ${total})`))}**. Na sua rotina, o treino está marcado para as ${ctx.profile.gymTime}; para mudar, veja [Ajustes › Rotina](/ajustes#rotina).`;
  }
  const sessions = (await getDoneSessions(ctx.userId)).filter((s) => s.date >= span.start!);
  const days = favoriteDays(byWeekday(sessions));
  const planned = ctx.profile.gymDays.length ? ` Sua rotina prevê ${list(ctx.profile.gymDays.map((d) => weekdayLong(d).toLowerCase()))}.` : "";
  if (!sessions.length) return `Não há treinos registrados ${span.text}.${planned}`;
  // Sem um dia preferido, a divisão pela semana diz mais.
  const counts = byWeekday(sessions);
  const each = [1, 2, 3, 4, 5, 6, 0].filter((d) => counts[d]).map((d) => `${weekdayLong(d).split("-")[0]!.toLowerCase()} (${counts[d]})`);
  return `${capitalize(span.text)}, ${days ? `os dias em que você mais treinou foram **${days}**, de ${plural(sessions.length, "treino", "treinos")}` : `${sessions.length === 1 ? "seu único treino foi" : `seus ${sessions.length} treinos ficaram assim`}: **${list(each)}**`}.${planned}\n\n[Ver a frequência](/treino/evolucao)`;
}
