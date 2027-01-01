import { addDays, addMonths, diffDays, endOfMonth, formatDateBr, startOfMonth, startOfWeek } from "@/lib/dates";

/**
 * Um período que já passou, do jeito que a pessoa fala: "nesta semana", "nos últimos 3 meses", "em
 * outubro", "desde que comecei". Funções puras; o texto chega sem acentos e com as abreviações
 * resolvidas (plainWords).
 */
export type PastSpan = {
  /** null: desde o primeiro registro. */
  start: string | null;
  end: string;
  /** Completa a frase "você treinou 9 vezes …". */
  text: string;
  /** O período igual logo antes, para comparar (com os mesmos dias, quando este ainda não acabou). */
  before: { start: string; end: string; text: string } | null;
  /** O mesmo período na tela de relatório, quando existe. */
  report?: string;
  /**
   * Um dia só, dito pela pessoa ("hoje", "ontem"). Comparar o começo com o fim não serve: no dia 1º, "neste mês" e
   * "neste ano" também começam e terminam hoje, e na segunda-feira "nesta semana" também.
   */
  day?: true;
};

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTH_WORDS = "janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
const monthNumber = (word: string) => MONTH_WORDS.split("|").indexOf(word) + 1;
const NUMBERS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, quinze: 15, vinte: 20, trinta: 30, sessenta: 60, noventa: 90 };
const pad = (n: number) => String(n).padStart(2, "0");

const day = (date: string, text: string): PastSpan => ({ start: date, end: date, text, before: null, day: true });

function week(start: string, today: string, text: string): PastSpan {
  const end = addDays(start, 6);
  const running = end >= today;
  const cut = running ? today : end;
  return {
    start,
    end: cut,
    text,
    before: { start: addDays(start, -7), end: addDays(cut, -7), text: running ? "nos mesmos dias da semana passada" : "na semana anterior" },
    report: `periodo=semana&semana=${start}`,
  };
}

function month(start: string, today: string, text: string): PastSpan {
  const end = endOfMonth(start);
  const running = end >= today;
  const cut = running ? today : end;
  const previous = addMonths(start, -1);
  const sameDay = addDays(previous, diffDays(start, cut));
  const last = endOfMonth(previous);
  return {
    start,
    end: cut,
    text,
    before: { start: previous, end: running && sameDay < last ? sameDay : last, text: running ? "nos mesmos dias do mês passado" : `em ${MONTHS[Number(previous.slice(5, 7)) - 1]}` },
    report: `periodo=mes&mes=${start.slice(0, 7)}`,
  };
}

function year(y: number, today: string, text: string): PastSpan {
  const running = String(y) === today.slice(0, 4);
  const end = running ? today : `${y}-12-31`;
  // 29 de fevereiro não existe no ano anterior: vale o dia 28.
  const same = end.endsWith("-02-29") ? `${y - 1}-02-28` : `${y - 1}${end.slice(4)}`;
  return { start: `${y}-01-01`, end, text, before: { start: `${y - 1}-01-01`, end: same, text: running ? "nos mesmos dias do ano passado" : `em ${y - 1}` }, ...(running ? { report: "periodo=ano" } : {}) };
}

/** `days` dias corridos até hoje. */
function lastDays(days: number, today: string, text: string, before: string): PastSpan {
  const start = addDays(today, 1 - days);
  return { start, end: today, text, before: { start: addDays(start, -days), end: addDays(start, -1), text: before } };
}

export function lastOf(amount: number, unit: "dia" | "semana" | "mes" | "ano", today: string): PastSpan {
  if (unit === "ano") return amount === 1 ? { ...lastOf(12, "mes", today), report: "periodo=ano" } : lastOf(12 * amount, "mes", today);
  if (unit === "dia") return lastDays(amount, today, `nos últimos ${amount} dias`, `nos ${amount} dias anteriores`);
  if (unit === "semana") return amount === 1 ? lastDays(7, today, "nos últimos 7 dias", "nos 7 dias anteriores") : lastDays(7 * amount, today, `nas últimas ${amount} semanas`, `nas ${amount} semanas anteriores`);
  if (amount === 1) return lastDays(30, today, "nos últimos 30 dias", "nos 30 dias anteriores");
  const start = addDays(addMonths(today, -amount), 1);
  const text = `nos últimos ${amount} meses`;
  return { start, end: today, text, before: { start: addDays(addMonths(today, -2 * amount), 1), end: addDays(start, -1), text: `nos ${amount} meses anteriores` }, ...(amount === 3 ? { report: "periodo=trimestre" } : {}) };
}

/** Desde o primeiro registro. */
export const sinceEver = (today: string): PastSpan => ({ start: null, end: today, text: "desde o começo", before: null });

const since = (start: string, today: string, text: string): PastSpan => ({ start, end: today, text, before: null });

/** O começo do mês citado mais recente que já chegou (em dezembro, "janeiro" é o deste ano; em março, "outubro" é o do ano passado). */
function monthStart(word: string, saidYear: string | undefined, today: string): string | null {
  const m = monthNumber(word);
  const y = saidYear ? Number(saidYear) : m > Number(today.slice(5, 7)) ? Number(today.slice(0, 4)) - 1 : Number(today.slice(0, 4));
  const start = `${y}-${pad(m)}-01`;
  return start > today ? null : start;
}

const monthName = (start: string, today: string) => `${MONTHS[Number(start.slice(5, 7)) - 1]}${start.slice(0, 4) === today.slice(0, 4) ? "" : ` de ${start.slice(0, 4)}`}`;

type Rule = [RegExp, (m: RegExpExecArray, today: string) => PastSpan | null];

const AMOUNT = `(\\d{1,3}|${Object.keys(NUMBERS).join("|")})`;
const count = (word: string) => NUMBERS[word] ?? Number(word);
const unitOf = (word: string) => (word.startsWith("dia") ? "dia" : word.startsWith("semana") ? "semana" : word.startsWith("ano") ? "ano" : "mes") as "dia" | "semana" | "mes" | "ano";
/** Do que sobra na frase, some também a preposição do período ("nos últimos 3 meses" inteiro). */
const LEAD = "(?:(?:n[oa]s?|d[oa]s?|em|de|durante|ness[ea]s?|nest[ea]s?|n?aquel[ea]s?|ao longo d[oae]s?) )?";

/** De um mês ao outro ("entre agosto e dezembro") ou dois meses frente a frente ("o supino de agosto com o de dezembro"). */
const MONTH_PAIR = new RegExp(`\\b${LEAD}(entre )?(?:o )?(?:mes de )?(${MONTH_WORDS})(?: de (\\d{4}))? (e|a|ate|para|com|x|vs|versus)(?: o| a)?(?: mes)?(?: d[eo])? (${MONTH_WORDS})(?: de (\\d{4}))?\\b`);

function monthPair(u: string, today: string): { at: number; length: number; from: string; to: string } | null {
  const m = MONTH_PAIR.exec(u);
  const second = m && monthStart(m[5]!, m[6], today);
  if (!m || !second) return null;
  // "de novembro a fevereiro" anda no tempo; "novembro com fevereiro" são dois meses soltos, em qualquer ordem.
  const running = Boolean(m[1]) || /^(?:a|ate|para)$/.test(m[4]!);
  const first = monthStart(m[2]!, m[3], running ? second : today);
  if (!first || first === second) return null;
  return { at: m.index, length: m[0].length, from: first < second ? first : second, to: first < second ? second : first };
}

/** "compare agosto com dezembro": o mais recente, tendo o outro como comparação (nos mesmos dias, se o mês ainda não acabou). */
export function twoMonths(u: string, today: string): PastSpan | null {
  const pair = monthPair(u, today);
  if (!pair) return null;
  const span = month(pair.to, today, `em ${monthName(pair.to, today)}`);
  const last = endOfMonth(pair.from);
  const sameDay = addDays(pair.from, diffDays(pair.to, span.end));
  const running = endOfMonth(pair.to) >= today && sameDay < last;
  return { ...span, before: { start: pair.from, end: running ? sameDay : last, text: `${running ? "nos mesmos dias de" : "em"} ${monthName(pair.from, today)}` } };
}

const RULES: Rule[] = [
  [
    new RegExp(`\\b(?:desde|a partir de|de)(?: o)?(?: mes de)? (${MONTH_WORDS})(?: de (\\d{4}))?(?: (?:para ca|ate (?:hoje|agora)))?\\b`),
    (m, today) => {
      if (!/^(?:desde|a partir)/.test(m[0]) && !/(?:para ca|ate (?:hoje|agora))$/.test(m[0])) return null;
      const start = monthStart(m[1]!, m[2], today);
      return start === null ? null : since(start, today, `desde ${monthName(start, today)}`);
    },
  ],
  [
    /\bdesde (?:o )?(?:dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/,
    (m, today) => {
      const at = (y: number) => `${y}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
      let start = at(m[3] ? Number(m[3]) : Number(today.slice(0, 4)));
      if (start > today) start = at(Number(today.slice(0, 4)) - 1);
      const real = Number(m[2]) >= 1 && Number(m[2]) <= 12 && new Date(`${start}T12:00:00Z`).getUTCDate() === Number(m[1]);
      return real && start <= today ? since(start, today, `desde ${formatDateBr(start).slice(0, start.slice(0, 4) === today.slice(0, 4) ? 5 : 10)}`) : null;
    },
  ],
  [new RegExp(`\\b${LEAD}(?:ultim[oa]s )${AMOUNT} (dias|semanas|meses|anos)\\b|\\b${LEAD}${AMOUNT} ultim[oa]s (dias|semanas|meses|anos)\\b|\\b(?:em|ha|faz) ${AMOUNT} (dias|semanas|meses|anos)\\b`), (m, today) => inRange(count(m[1] ?? m[3] ?? m[5]!), unitOf(m[2] ?? m[4] ?? m[6]!), today)],
  [new RegExp(`\\b${LEAD}ultim[oa] (semana|mes|ano)\\b`), (m, today) => lastOf(1, unitOf(m[1]!), today)],
  [new RegExp(`\\b${LEAD}(?:ultimo |ultimos |ess[ea] |est[ea] )?(?:semestre|seis meses)\\b`), (_, today) => lastOf(6, "mes", today)],
  [new RegExp(`\\b${LEAD}(?:ultimo |ess[ea] |est[ea] )?trimestre\\b`), (_, today) => lastOf(3, "mes", today)],
  [new RegExp(`\\b${LEAD}(?:ultimos|poucos) meses\\b`), (_, today) => lastOf(3, "mes", today)],
  [new RegExp(`\\b${LEAD}(?:ultimas|poucas) semanas\\b`), (_, today) => lastOf(4, "semana", today)],
  [new RegExp(`\\b${LEAD}(?:ultimos|poucos) dias\\b|\\bultimamente\\b`), (_, today) => lastOf(30, "dia", today)],
  [new RegExp(`\\b${LEAD}(?:a )?semana (?:passada|anterior)\\b`), (_, today) => week(addDays(startOfWeek(today), -7), today, "na semana passada")],
  [new RegExp(`\\b${LEAD}(?:a )?semana retrasada\\b`), (_, today) => week(addDays(startOfWeek(today), -14), today, "na semana retrasada")],
  [new RegExp(`\\b${LEAD}(?:o )?mes (?:passado|anterior)\\b`), (_, today) => month(addMonths(startOfMonth(today), -1), today, "no mês passado")],
  [new RegExp(`\\b${LEAD}(?:o )?mes retrasado\\b`), (_, today) => month(addMonths(startOfMonth(today), -2), today, "no mês retrasado")],
  [new RegExp(`\\b${LEAD}(?:o )?ano (?:passado|anterior)\\b`), (_, today) => year(Number(today.slice(0, 4)) - 1, today, "no ano passado")],
  [
    new RegExp(`\\b${LEAD}(?:o )?(?:mes de )?(${MONTH_WORDS})(?: (?:de |do ano )?(\\d{4}|passado))?\\b`),
    (m, today) => {
      const start = monthStart(m[1]!, m[2] === "passado" ? String(Number(today.slice(0, 4)) - 1) : m[2], today);
      if (!start) return null;
      return start === startOfMonth(today) ? month(start, today, "neste mês") : month(start, today, `em ${monthName(start, today)}`);
    },
  ],
  [
    /\bem (20\d{2})\b/,
    (m, today) => (Number(m[1]) > Number(today.slice(0, 4)) ? null : m[1] === today.slice(0, 4) ? year(Number(m[1]), today, "neste ano") : year(Number(m[1]), today, `em ${m[1]}`)),
  ],
  [/\b(?:[nd]?ess[ea]|[nd]?est[ea]|na|da) (?:minha )?semana(?: (?:toda|inteira))?\b(?! (?:que vem|passada|anterior))/, (_, today) => week(startOfWeek(today), today, "nesta semana")],
  [/\b(?:[nd]?esse|[nd]?este|no|do) mes(?: (?:todo|inteiro))?\b(?! (?:que vem|passado|anterior))/, (_, today) => month(startOfMonth(today), today, "neste mês")],
  [/\b(?:[nd]?esse|[nd]?este|no|do|meu) ano(?: (?:todo|inteiro))?\b(?! (?:que vem|passado|anterior))/, (_, today) => year(Number(today.slice(0, 4)), today, "neste ano")],
  [/\banteontem\b/, (_, today) => day(addDays(today, -2), "anteontem")],
  [/\bontem\b/, (_, today) => day(addDays(today, -1), "ontem")],
  [/(?<!\bate )\bhoje\b/, (_, today) => day(today, "hoje")],
];

/** Só quando não há outro período: "quantos treinos eu já fiz este ano" é deste ano, não desde sempre. */
const EVER =
  /\bdesde (?:que (?:eu )?(?:comecei|entrei|uso|instalei)(?: (?:a treinar|a usar|no app|o app|aqui))?|o (?:comeco|inicio|primeiro (?:dia|treino))|sempre)\b|\b(?:no|ao) total\b|\b(?:ao|no) todo\b|\bate (?:hoje|agora)\b|\b(?:em|de) tod[oa] (?:a |o )?(?:vida|historico|periodo|tempo)\b|\bja (?=(?:fiz|treinei|levantei|bati|completei)\b)/;

function inRange(amount: number, unit: "dia" | "semana" | "mes" | "ano", today: string): PastSpan | null {
  const most = { dia: 999, semana: 260, mes: 120, ano: 10 }[unit];
  if (amount < 1 || amount > most) return null;
  return amount === 1 && unit === "dia" ? day(today, "hoje") : lastOf(amount, unit, today);
}

type Found = { at: number; length: number; span: PastSpan };

/** O primeiro período dito na frase; no empate, vale a ordem das regras. */
function firstSpan(u: string, today: string): Found | null {
  const pair = monthPair(u, today);
  if (pair) {
    const end = endOfMonth(pair.to);
    const text = `de ${monthName(pair.from, today)} a ${monthName(pair.to, today)}`;
    return { at: pair.at, length: pair.length, span: { start: pair.from, end: end > today ? today : end, text, before: null } };
  }
  let first: Found | null = null;
  for (const [re, make] of RULES) {
    const m = re.exec(u);
    if (!m || (first && m.index >= first.at)) continue;
    const span = make(m, today);
    if (span) first = { at: m.index, length: m[0].length, span };
  }
  if (first) return first;
  const m = EVER.exec(u);
  return m && { at: m.index, length: m[0].length, span: sinceEver(today) };
}

/** O período citado e o resto da frase, sem ele. De "este mês ou no mês passado" vale o primeiro, e o outro também sai do resto. */
export function findPastSpan(u: string, today: string): { span: PastSpan | null; rest: string } {
  let span: PastSpan | null = null;
  let rest = u;
  for (let i = 0; i < 3; i++) {
    const found = firstSpan(rest, today);
    if (!found) break;
    span ??= found.span;
    rest = `${rest.slice(0, found.at)} ${rest.slice(found.at + found.length)}`.replace(/\s+/g, " ").trim();
  }
  return { span, rest };
}

/** "e no passado?" depois de "este mês": o período igual, logo antes do que estava em assunto. */
export function stepBack(span: PastSpan | null, today: string): PastSpan | null {
  if (!span?.start) return null;
  if (span.text === "nesta semana") return week(addDays(span.start, -7), today, "na semana passada");
  if (span.text === "neste mês") return month(addMonths(span.start, -1), today, "no mês passado");
  if (span.text === "neste ano") return year(Number(span.start.slice(0, 4)) - 1, today, "no ano passado");
  if (span.report?.startsWith("periodo=semana")) return week(addDays(span.start, -7), today, "na semana anterior");
  if (span.report?.startsWith("periodo=mes")) return month(addMonths(span.start, -1), today, `em ${monthName(addMonths(span.start, -1), today)}`);
  return null;
}
