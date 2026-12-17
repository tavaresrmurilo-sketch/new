/**
 * Relatórios semanais e mensais (módulo puro): períodos, sugestões e o texto opcional para
 * compartilhar. Tudo é calculado só com o que a pessoa registrou; nada é estimado.
 */
import { addDays, addMonths, diffDays, endOfMonth, formatDateShort, formatMonthYear, isValidDate, startOfMonth, startOfWeek } from "@/lib/dates";

export type PeriodKind = "semana" | "mes";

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
};

export function weekPeriod(anyDay: string, today: string): ReportPeriod {
  const day = isValidDate(anyDay) && anyDay <= today ? anyDay : today;
  const start = startOfWeek(day);
  const end = addDays(start, 6);
  const cutoff = today < end ? today : end;
  const elapsedDays = diffDays(start, cutoff) + 1;
  const prevStart = addDays(start, -7);
  const prevEnd = addDays(start, -1);
  return {
    kind: "semana",
    start,
    end,
    cutoff,
    complete: today > end,
    elapsedDays,
    totalDays: 7,
    prevStart,
    prevEnd,
    prevCutoff: addDays(prevStart, elapsedDays - 1),
    label: `${formatDateShort(start)} a ${formatDateShort(end)}`,
    query: `periodo=semana&semana=${start}`,
  };
}

/** `month` no formato AAAA-MM; inválido ou futuro: o mês atual. */
export function monthPeriod(month: string | null | undefined, today: string): ReportPeriod {
  const candidate = month && /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : null;
  const start = candidate && isValidDate(candidate) && candidate <= today ? candidate : startOfMonth(today);
  const end = endOfMonth(start);
  const cutoff = today < end ? today : end;
  const elapsedDays = diffDays(start, cutoff) + 1;
  const prevStart = startOfMonth(addMonths(start, -1));
  const prevEnd = endOfMonth(prevStart);
  const prevCutoffRaw = addDays(prevStart, elapsedDays - 1);
  return {
    kind: "mes",
    start,
    end,
    cutoff,
    complete: today > end,
    elapsedDays,
    totalDays: diffDays(start, end) + 1,
    prevStart,
    prevEnd,
    prevCutoff: prevCutoffRaw > prevEnd ? prevEnd : prevCutoffRaw,
    label: formatMonthYear(start).replace(/^./, (c) => c.toUpperCase()),
    query: `periodo=mes&mes=${start.slice(0, 7)}`,
  };
}

/** Os números do período que as sugestões usam (os mesmos do resumo do relatório). */
export type SuggestionInput = {
  kind: PeriodKind;
  sessionsDone: number;
  sessionsPlanned: number;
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
  const period = s.kind === "mes" ? "no mês" : "na semana";
  if (s.painDays >= 2) {
    out.push({ text: `Você registrou dor em ${s.painDays} dias ${period}. Priorize a recuperação e, se continuar, procure um profissional de saúde.`, href: "/recuperacao", cta: "Abrir Recuperação" });
  }
  if (s.sessionsPlanned > 0 && s.sessionsDone < s.sessionsPlanned * 0.6) {
    out.push({
      text: `Foram ${s.sessionsDone} de ${s.sessionsPlanned} treinos planejados. Se a rotina está apertada, ajuste os dias das fichas para algo que caiba na sua semana.`,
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
      s.sessionsPlanned > 0 && s.sessionsDone >= s.sessionsPlanned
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
  const when = input.kind === "mes" ? `Meu mês (${input.label.toLowerCase()})` : `Minha semana (${input.label})`;
  return parts.length ? `${when} no PROJECT 2027: ${parts.join(", ")}. Sua melhor versão começa hoje.` : `${when} no PROJECT 2027. Sua melhor versão começa hoje.`;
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
    out.push({ tone: w.habitsDone / w.habitsTarget >= 0.7 ? "ok" : "info", text: `Hábitos: ${Math.round((w.habitsDone / w.habitsTarget) * 100)}% cumpridos (${w.habitsDone} de ${w.habitsTarget}).` });
  if (w.mobilityMinutes > 0) out.push({ tone: "ok", text: `${w.mobilityMinutes} min de mobilidade.` });
  return out;
}
