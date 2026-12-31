/**
 * Relatórios de evolução (módulo puro): períodos, sugestões e o texto opcional para compartilhar.
 * Tudo é calculado só com o que a pessoa registrou; nada é estimado.
 */
import { APP_NAME } from "@/lib/brand";
import { addDays, addMonths, diffDays, endOfMonth, formatDateShort, formatDayMonth, formatMonthYear, isValidDate, startOfMonth, startOfWeek } from "@/lib/dates";
import type { BucketSize } from "@/lib/training/evolution";

export type PeriodKind = "semana" | "mes" | "trimestre" | "ano";

export type ReportPeriod = {
  kind: PeriodKind;
  start: string;
  end: string;
  /** Dados considerados até este dia (hoje, no período em andamento). */
  cutoff: string;
  complete: boolean;
  elapsedDays: number;
  totalDays: number;
  prevStart: string;
  prevEnd: string;
  /** Período anterior até o mesmo número de dias (comparação justa com um período em andamento). */
  prevCutoff: string;
  label: string;
  /** Parâmetros de endereço deste período (para navegar e baixar o PDF). */
  query: string;
  /** Os do período anterior e, se este já acabou, os do seguinte. */
  previousQuery: string;
  nextQuery: string | null;
  /** Tamanho de cada pedaço nos gráficos. */
  bucket: BucketSize;
};

type PeriodWords = {
  tab: string;
  title: string;
  done: string;
  previous: string;
  next: string;
  /** "vs. semana anterior", "mesmos dias da semana anterior" e "na semana". */
  before: string;
  ofBefore: string;
  in: string;
};

/** Como cada período aparece na tela e no PDF. */
export const PERIOD: Record<PeriodKind, PeriodWords> = {
  semana: {
    tab: "Semana",
    title: "Relatório semanal",
    done: "Semana completa",
    previous: "Semana anterior",
    next: "Próxima semana",
    before: "semana anterior",
    ofBefore: "da semana anterior",
    in: "na semana",
  },
  mes: {
    tab: "Mês",
    title: "Relatório mensal",
    done: "Mês completo",
    previous: "Mês anterior",
    next: "Próximo mês",
    before: "mês anterior",
    ofBefore: "do mês anterior",
    in: "no mês",
  },
  trimestre: {
    tab: "3 meses",
    title: "Relatório de 3 meses",
    done: "13 semanas completas",
    previous: "3 meses anteriores",
    next: "3 meses seguintes",
    before: "3 meses anteriores",
    ofBefore: "dos 3 meses anteriores",
    in: "em 3 meses",
  },
  ano: {
    tab: "Ano",
    title: "Relatório anual",
    done: "12 meses completos",
    previous: "12 meses anteriores",
    next: "12 meses seguintes",
    before: "12 meses anteriores",
    ofBefore: "dos 12 meses anteriores",
    in: "em 12 meses",
  },
};

type Frame = { kind: PeriodKind; start: string; end: string; prevStart: string; label: string; bucket: BucketSize; queryAt: (step: -1 | 0 | 1) => string };

function periodOf({ kind, start, end, prevStart, label, bucket, queryAt }: Frame, today: string): ReportPeriod {
  const cutoff = today < end ? today : end;
  const elapsedDays = diffDays(start, cutoff) + 1;
  const prevEnd = addDays(start, -1);
  const sameDays = addDays(prevStart, elapsedDays - 1);
  const complete = today > end;
  return {
    kind,
    start,
    end,
    cutoff,
    complete,
    elapsedDays,
    totalDays: diffDays(start, end) + 1,
    prevStart,
    prevEnd,
    prevCutoff: complete || sameDays > prevEnd ? prevEnd : sameDays,
    label,
    query: queryAt(0),
    previousQuery: queryAt(-1),
    nextQuery: complete ? queryAt(1) : null,
    bucket,
  };
}

const pastOr = (day: string | null | undefined, today: string) => (day && isValidDate(day) && day <= today ? day : today);

export function weekPeriod(anyDay: string, today: string): ReportPeriod {
  const start = startOfWeek(pastOr(anyDay, today));
  const end = addDays(start, 6);
  return periodOf(
    {
      kind: "semana",
      start,
      end,
      prevStart: addDays(start, -7),
      label: `${formatDateShort(start)} a ${formatDateShort(end)}`,
      bucket: "dia",
      queryAt: (step) => `periodo=semana&semana=${addDays(start, 7 * step)}`,
    },
    today,
  );
}

const monthStart = (month: string | null | undefined, today: string) => startOfMonth(pastOr(month && /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : null, today));

/** `month` no formato AAAA-MM; inválido ou futuro: o mês atual. */
export function monthPeriod(month: string | null | undefined, today: string): ReportPeriod {
  const start = monthStart(month, today);
  return periodOf(
    {
      kind: "mes",
      start,
      end: endOfMonth(start),
      prevStart: addMonths(start, -1),
      label: formatMonthYear(start).replace(/^./, (c) => c.toUpperCase()),
      bucket: "semana",
      queryAt: (step) => `periodo=mes&mes=${addMonths(start, step).slice(0, 7)}`,
    },
    today,
  );
}

const QUARTER_DAYS = 13 * 7;

/** Três meses corridos: 13 semanas inteiras (de segunda a domingo) que terminam na semana do dia dado. */
export function quarterPeriod(anyDay: string | null | undefined, today: string): ReportPeriod {
  const end = addDays(startOfWeek(pastOr(anyDay, today)), 6);
  const start = addDays(end, 1 - QUARTER_DAYS);
  return periodOf(
    {
      kind: "trimestre",
      start,
      end,
      prevStart: addDays(start, -QUARTER_DAYS),
      label: `${formatDayMonth(start)} a ${formatDayMonth(end)}`,
      bucket: "semana",
      // O seguinte nunca passa da semana atual (um dia futuro no endereço volta para hoje).
      queryAt: (step) => `periodo=trimestre&fim=${addDays(end, QUARTER_DAYS * step)}`,
    },
    today,
  );
}

/** Doze meses corridos que terminam no mês dado. */
export function yearPeriod(month: string | null | undefined, today: string): ReportPeriod {
  const last = monthStart(month, today);
  const start = addMonths(last, -11);
  const short = (d: string) => `${formatMonthYear(d).slice(0, 3)}/${d.slice(0, 4)}`;
  return periodOf(
    {
      kind: "ano",
      start,
      end: endOfMonth(last),
      prevStart: addMonths(start, -12),
      label: `${short(start)} a ${short(last)}`,
      bucket: "mes",
      queryAt: (step) => `periodo=ano&mes=${addMonths(last, 12 * step).slice(0, 7)}`,
    },
    today,
  );
}

/** O período pedido no endereço da tela ou do PDF; na falta, a semana atual. */
export function periodFrom(params: { periodo?: string | null; semana?: string | null; mes?: string | null; fim?: string | null }, today: string): ReportPeriod {
  if (params.periodo === "mes") return monthPeriod(params.mes, today);
  if (params.periodo === "trimestre") return quarterPeriod(params.fim, today);
  if (params.periodo === "ano") return yearPeriod(params.mes, today);
  return weekPeriod(params.semana ?? today, today);
}

/** Os números do período que as sugestões usam (os mesmos do resumo do relatório). */
export type SuggestionInput = {
  kind: PeriodKind;
  sessionsDone: number;
  sessionsPlanned: number;
  sessionsDue: number;
  nightsLogged: number;
  nightsInRange: number;
  hydrationDaysLogged: number;
  hydrationDaysOnGoal: number;
  habitsDone: number;
  habitsTarget: number;
  painDays: number;
  checkins: number;
  mobilityMinutes: number;
};

export type Suggestion = { text: string; href: string; cta: string };

/**
 * Sugestões práticas e conservadoras a partir do período (no máximo 4). Nada de dieta, peso ou
 * cobrança: só ajustes de rotina que a própria pessoa pode fazer no app.
 */
export function reportSuggestions(s: SuggestionInput): Suggestion[] {
  const out: Suggestion[] = [];
  const period = PERIOD[s.kind].in;
  // Num período longo, dor em um ou outro dia não é um sinal; na semana e no mês, dois dias já são.
  if (s.painDays >= { semana: 2, mes: 2, trimestre: 5, ano: 15 }[s.kind]) {
    out.push({ text: `Você registrou dor em ${s.painDays} dias ${period}. Priorize a recuperação e, se continuar, procure um profissional de saúde.`, href: "/recuperacao", cta: "Abrir Recuperação" });
  }
  // Só com o que já devia ter acontecido: no começo da semana ou do mês, ninguém está atrasado.
  if (s.sessionsDue > 0 && s.sessionsDone < s.sessionsDue * 0.6) {
    out.push({
      text: `Foram ${s.sessionsDone} de ${s.sessionsDue} ${s.sessionsDue === 1 ? "treino planejado" : "treinos planejados"}${s.sessionsDue < s.sessionsPlanned ? " até aqui" : ""}. Se a rotina está apertada, ajuste os dias das fichas para algo que caiba na sua semana.`,
      href: "/treino/fichas",
      cta: "Ajustar fichas",
    });
  }
  if (s.nightsLogged >= 3 && s.nightsInRange < s.nightsLogged * 0.5) {
    out.push({ text: "O sono ficou abaixo da faixa recomendada em boa parte das noites. O lembrete “Hora de desacelerar” ajuda a começar a rotina da noite mais cedo.", href: "/ajustes#notif-sono", cta: "Ajustar lembrete" });
  }
  if (s.hydrationDaysLogged >= 3 && s.hydrationDaysOnGoal < s.hydrationDaysLogged * 0.5) {
    out.push({ text: "A meta de água ficou de fora na maioria dos dias com registro. Deixar a garrafa à vista e usar os lembretes de água costuma ajudar.", href: "/nutricao/agua", cta: "Abrir a água" });
  } else if (s.hydrationDaysLogged === 0) {
    out.push({ text: "Registre a água por alguns dias para o relatório mostrar a sua média.", href: "/nutricao/agua", cta: "Registrar água" });
  }
  if (s.habitsTarget > 0 && s.habitsDone < s.habitsTarget * 0.5) {
    out.push({ text: "Poucos hábitos cumpridos. Comece com 1 ou 2 hábitos que caibam no dia e aumente aos poucos.", href: "/hoje#habitos", cta: "Ver hábitos" });
  }
  if (s.checkins === 0 && s.nightsLogged === 0) {
    out.push({ text: "Faça o check-in da manhã: em 20 segundos, ele ajuda a ajustar o treino ao seu dia.", href: "/recuperacao", cta: "Fazer check-in" });
  }
  if (out.length === 0) {
    out.push(
      s.sessionsDue > 0 && s.sessionsDone >= s.sessionsDue
        ? { text: `Constância em dia ${period}: os treinos planejados foram cumpridos. Registre as cargas para acompanhar a evolução de cada exercício.`, href: "/treino/evolucao", cta: "Ver evolução" }
        : { text: `Bom equilíbrio ${period}. Continue registrando treinos, sono e água para comparar com o próximo relatório.`, href: "/hoje", cta: "Abrir Hoje" },
    );
  }
  return out.slice(0, 4);
}

/**
 * Texto opcional para compartilhar conquistas: só treinos, recordes e dias ativos (nada de
 * sono, dor, água ou outros dados de saúde). A pessoa vê o texto antes de compartilhar.
 */
export function reportShareText(input: { kind: PeriodKind; label: string; sessionsDone: number; records: number; activeDays: number }): string {
  const parts: string[] = [];
  if (input.sessionsDone > 0) parts.push(`${input.sessionsDone} ${input.sessionsDone === 1 ? "treino concluído" : "treinos concluídos"}`);
  if (input.records > 0) parts.push(`${input.records} ${input.records === 1 ? "recorde pessoal" : "recordes pessoais"}`);
  if (input.activeDays > 0) parts.push(`${input.activeDays} ${input.activeDays === 1 ? "dia ativo" : "dias ativos"}`);
  const when = { semana: "Minha semana", mes: "Meu mês", trimestre: "Meus 3 meses", ano: "Meu ano" }[input.kind] + ` (${input.label.toLowerCase()})`;
  return parts.length ? `${when} no ${APP_NAME}: ${parts.join(", ")}. Sua melhor versão começa hoje.` : `${when} no ${APP_NAME}. Sua melhor versão começa hoje.`;
}

/** Caracteres além do Latin-1 que as fontes padrão do PDF (WinAnsi) também têm. */
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const REPLACE: Record<string, string> = { "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "★": "*", "✓": "v", "\u00a0": " ", "\u202f": " " };

/** Texto que as fontes padrão do PDF conseguem escrever (troca ou remove o que não existe nelas). */
export function pdfSafe(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (REPLACE[ch] !== undefined) out += REPLACE[ch];
    else if (code === 10 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || WIN_ANSI_EXTRA.has(ch)) out += ch;
  }
  return out;
}

export type Highlight = { tone: "ok" | "warn" | "info"; text: string };

type HighlightInput = {
  kind?: PeriodKind;
  sessionsDone: number;
  sessionsPlanned: number;
  volumeKg: number;
  sleepAvgMin: number | null;
  nightsLogged: number;
  nightsInRange: number;
  hydrationDaysLogged: number;
  hydrationDaysOnGoal: number;
  painDays: number;
  habitsDone: number;
  habitsTarget: number;
  mobilityMinutes: number;
};

const formatMinutes = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
};

/** Destaques em frases curtas (os mesmos na tela e no PDF). */
export function reportHighlights(w: HighlightInput, goalMl: number, sleep: { min: number; max: number }): Highlight[] {
  const out: Highlight[] = [];
  if (w.sessionsPlanned > 0) {
    out.push({
      tone: w.sessionsDone >= w.sessionsPlanned ? "ok" : "info",
      text: `Treinos: ${w.sessionsDone} de ${w.sessionsPlanned} ${w.sessionsPlanned === 1 ? "treino planejado" : "treinos planejados"}${w.volumeKg > 0 ? `, ${w.volumeKg.toLocaleString("pt-BR")} kg de volume` : ""}.`,
    });
  } else if (w.sessionsDone > 0) {
    out.push({ tone: "ok", text: `${w.sessionsDone} ${w.sessionsDone === 1 ? "treino concluído" : "treinos concluídos"}.` });
  }
  if (w.nightsLogged > 0 && w.sleepAvgMin !== null) {
    out.push({
      tone: w.sleepAvgMin >= sleep.min * 60 ? "ok" : "warn",
      text: `Sono: média de ${formatMinutes(w.sleepAvgMin)} em ${w.nightsLogged} ${w.nightsLogged === 1 ? "noite registrada" : "noites registradas"}; ${w.nightsInRange} na faixa de ${sleep.min} a ${sleep.max} h.`,
    });
  }
  if (w.hydrationDaysLogged > 0) {
    out.push({
      tone: w.hydrationDaysOnGoal >= w.hydrationDaysLogged * 0.7 ? "ok" : "info",
      text: `Hidratação: meta de ${(goalMl / 1000).toLocaleString("pt-BR")} L batida em ${w.hydrationDaysOnGoal} de ${w.hydrationDaysLogged} ${w.hydrationDaysLogged === 1 ? "dia" : "dias"} com registro.`,
    });
  }
  if (w.painDays > 0) out.push({ tone: "warn", text: `Dor registrada em ${w.painDays} ${w.painDays === 1 ? "dia" : "dias"}. Pegue leve e, se continuar, procure um profissional de saúde.` });
  if (w.habitsTarget > 0)
    out.push({ tone: w.habitsDone / w.habitsTarget >= 0.7 ? "ok" : "info", text: `Hábitos: ${Math.round((w.habitsDone / w.habitsTarget) * 100)}% cumpridos (${w.habitsDone.toLocaleString("pt-BR")} de ${w.habitsTarget.toLocaleString("pt-BR")}).` });
  if (w.mobilityMinutes > 0) out.push({ tone: "ok", text: `${w.mobilityMinutes.toLocaleString("pt-BR")} min de mobilidade.` });
  return out;
}
