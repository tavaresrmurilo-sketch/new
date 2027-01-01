import { addDays, weekdayOf } from "@/lib/dates";

/**
 * Leitura de datas e horários em mensagens em português (modo básico do assistente).
 * Funções puras: recebem o texto já normalizado por normalizeMessage.
 */

const WEEKDAYS: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };

/** Minúsculas e sem acentos, preservando o comprimento do texto (para recortar o original). */
export function normalizeMessage(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export type Span = { start: number; end: number };

const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SMALL_NUMBERS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const spanOf = (m: RegExpExecArray): Span => ({ start: m.index, end: m.index + m[0].length });

/** Dia e mês (sem ano, a próxima ocorrência); null quando a data não existe. */
function dayAndMonth(day: number, month: number, year: string | undefined, today: string): string | null {
  const pad = (x: number) => String(x).padStart(2, "0");
  const at = (y: number) => `${y}-${pad(month)}-${pad(day)}`;
  let date = at(year ? Number(year.length === 2 ? `20${year}` : year) : Number(today.slice(0, 4)));
  if (!year && date < today) date = at(Number(today.slice(0, 4)) + 1);
  const valid = month >= 1 && month <= 12 && day >= 1 && day <= 31 && new Date(`${date}T12:00:00Z`).getUTCDate() === day;
  return valid ? date : null;
}

export function findDate(n: string, today: string): { date: string; span: Span } | null {
  let m = /\b(?:depois|dps) de aman?ha\b/.exec(n);
  if (m) return { date: addDays(today, 2), span: spanOf(m) };
  m = /\b(hoje|hj|amanha|amnha|amnh|amanh)\b/.exec(n);
  if (m) return { date: m[1].startsWith("h") ? today : addDays(today, 1), span: spanOf(m) };
  m = /\b(?:daqui a|em) (\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez) (dias?|semanas?)\b/.exec(n);
  if (m) {
    const amount = SMALL_NUMBERS[m[1]] ?? Number(m[1]);
    return { date: addDays(today, m[2].startsWith("s") ? amount * 7 : amount), span: spanOf(m) };
  }
  m = new RegExp(`\\b(?:(?:no |para o |pro )?dia )?(\\d{1,2}|primeiro) de (${MONTHS.join("|")})(?: de (\\d{4}))?\\b`).exec(n);
  if (m) {
    const date = dayAndMonth(m[1] === "primeiro" ? 1 : Number(m[1]), MONTHS.indexOf(m[2]) + 1, m[3], today);
    if (date) return { date, span: spanOf(m) };
  }
  m = /\b(?:(?:no|para o|pro)\s+)?dia\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b|\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(n);
  if (m) {
    const date = dayAndMonth(Number(m[1] ?? m[4]), Number(m[2] ?? m[5]), m[3] ?? m[6], today);
    if (date) return { date, span: spanOf(m) };
  }
  m = /\b(?:(?:na|no|nesta|neste|esta|este|proxima|proximo|para|pra)\s+)?(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira| feira)?( que vem)?\b/.exec(n);
  if (m) {
    const diff = (WEEKDAYS[m[1]] - weekdayOf(today) + 7) % 7;
    return { date: addDays(today, diff === 0 && m[2] ? 7 : diff), span: spanOf(m) };
  }
  m = /\b(?:no |para o |pro )?dia\s+(\d{1,2})\b/.exec(n);
  if (m) {
    const d = Number(m[1]);
    const [y, mo] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
    for (let k = 0; k < 2; k++) {
      const yy = mo + k > 12 ? y + 1 : y;
      const mm = ((mo + k - 1) % 12) + 1;
      const date = `${yy}-${String(mm).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (new Date(`${date}T12:00:00Z`).getUTCDate() === d && date >= today) return { date, span: spanOf(m) };
    }
  }
  return null;
}

const clock = (h: number, min: number) => `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;

/** "das 14h às 16h", "de 9:00 até 10:30": início e fim. */
export function findTimeRange(n: string): { start: string; end: string; span: Span } | null {
  const m = /\b(?:das?|de)\s+(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas)?\s*(?:as|a|ate as?|ate)\s+(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas)?\b/.exec(n);
  if (!m) return null;
  const [h1, m1, h2, m2] = [Number(m[1]), Number(m[2] ?? 0), Number(m[3]), Number(m[4] ?? 0)];
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59 || h2 * 60 + m2 <= h1 * 60 + m1) return null;
  return { start: clock(h1, m1), end: clock(h2, m2), span: spanOf(m) };
}

export function findTime(n: string): { time: string; span: Span } | null {
  // "3 da tarde", "às 8 e meia da noite"
  const spoken = /\b(?:(?:as|pras|ate as|por volta das)\s+)?(\d{1,2})(?:[:h](\d{2})| e (meia|quinze|trinta))?\s*(?:h|hs|horas)?\s+da (manha|tarde|noite|madrugada)\b/.exec(n);
  if (spoken) {
    const min = spoken[2] ? Number(spoken[2]) : spoken[3] ? (spoken[3] === "quinze" ? 15 : 30) : 0;
    let h = Number(spoken[1]);
    if ((spoken[4] === "tarde" || spoken[4] === "noite") && h < 12) h += 12;
    if (h <= 23 && min <= 59) return { time: clock(h, min), span: spanOf(spoken) };
  }
  const half = /\b(?:as|pras)\s+(\d{1,2}) e (meia|quinze|trinta)\b/.exec(n);
  if (half && Number(half[1]) <= 23) return { time: clock(Number(half[1]), half[2] === "quinze" ? 15 : 30), span: spanOf(half) };
  const patterns = [
    /\b(?:as|pras|a partir das|ate as|por volta das)\s+(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas)?\b/,
    /\b(\d{1,2}):(\d{2})\b/,
    /\b(\d{1,2})h(\d{2})?\b/,
    // "2 horas" depois de "em", "por" ou "de" é duração, não horário.
    /(?<!\b(?:em|daqui|por|durante|de|cada|ha|umas|mais|menos) )(?<!\bdaqui a )\b(\d{1,2})\s+horas\b/,
  ];
  for (const re of patterns) {
    const m = re.exec(n);
    if (!m) continue;
    const h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    if (h > 23 || min > 59) continue;
    return { time: clock(h, min), span: spanOf(m) };
  }
  const noon = /\b(?:ao )?meio[- ]dia( e meia)?\b/.exec(n);
  return noon ? { time: noon[1] ? "12:30" : "12:00", span: spanOf(noon) } : null;
}

/** "em 2 horas", "daqui a meia hora", "daqui 40 minutos": quanto tempo falta, em minutos. */
export function findDelay(n: string): { minutes: number; span: Span } | null {
  const m = /\b(?:daqui a|daqui|em) (?:(meia hora)|(\d{1,3}|uma|duas|tres|quatro|cinco|seis|dez|quinze|vinte|trinta|quarenta) ?(horas?|h|minutos?|min)( e meia)?)\b/.exec(n);
  if (!m) return null;
  if (m[1]) return { minutes: 30, span: spanOf(m) };
  const amount = SMALL_NUMBERS[m[2]] ?? { quinze: 15, vinte: 20, trinta: 30, quarenta: 40 }[m[2]] ?? Number(m[2]);
  const minutes = m[3].startsWith("h") ? amount * 60 + (m[4] ? 30 : 0) : amount;
  return minutes > 0 && minutes <= 24 * 60 ? { minutes, span: spanOf(m) } : null;
}

/** "por 30 minutos", "com duração de 1 hora e meia": quanto dura, em minutos. */
export function findDuration(n: string): { minutes: number; span: Span } | null {
  const m = /\b(?:por|durante|com (?:a )?duracao de|duracao de|de) (?:(meia hora)|(\d{1,3}|uma|duas|tres|quatro|dez|quinze|vinte|trinta|quarenta) ?(horas?|h|minutos?|min)( e meia)?)\b(?! (?:da|as|ate)\b)/.exec(n);
  if (!m) return null;
  const amount = m[1] ? 30 : (SMALL_NUMBERS[m[2]] ?? { quinze: 15, vinte: 20, trinta: 30, quarenta: 40 }[m[2]] ?? Number(m[2]));
  const minutes = m[1] || !m[3].startsWith("h") ? amount : amount * 60 + (m[4] ? 30 : 0);
  return minutes >= 5 && minutes <= 12 * 60 ? { minutes, span: spanOf(m) } : null;
}

const WEEKDAY_WORDS: Array<[RegExp, number]> = [
  [/\bdomingos?\b/, 0],
  [/\bsegundas?(?:-feira)?\b/, 1],
  [/\btercas?(?:-feira)?\b/, 2],
  [/\bquartas?(?:-feira)?\b/, 3],
  [/\bquintas?(?:-feira)?\b/, 4],
  [/\bsextas?(?:-feira)?\b/, 5],
  [/\bsabados?\b/, 6],
];

/** Dias da semana citados: "segunda, quarta e sexta", "de segunda a sexta", "todos os dias". */
export type Repeat = "todo_dia" | "toda_semana" | "todo_mes";

/**
 * "todo dia", "toda segunda", "todo dia 10", "todo mês". O trecho devolvido é só o que indica a
 * repetição: o dia da semana ou do mês continua no texto para virar a primeira data.
 */
export function findRepeat(n: string): { repeat: Repeat; span: Span } | null {
  const rules: Array<[RegExp, Repeat]> = [
    [/\b(?:todo\s+mes|mensalmente|todos\s+os\s+meses|todo(?=\s+dia\s+\d{1,2}(?![\d:]|\s*h)))/, "todo_mes"],
    [/\b(?:toda\s+semana|semanalmente|tod[oa]s?(?:\s+[ao]s)?(?=\s+(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)))/, "toda_semana"],
    [/\b(?:todo\s+(?:santo\s+)?dia|todos\s+os\s+dias|diariamente|cada\s+dia)\b/, "todo_dia"],
  ];
  for (const [re, repeat] of rules) {
    const m = re.exec(n);
    if (m) return { repeat, span: { start: m.index, end: m.index + m[0].length } };
  }
  return null;
}

export function parseWeekdays(n: string): number[] {
  if (/\btodos os dias\b|\btodo dia\b|\bdiariamente\b/.test(n)) return [0, 1, 2, 3, 4, 5, 6];
  if (/\bdias (?:de semana|uteis)\b/.test(n)) return [1, 2, 3, 4, 5];
  const range = /\bde (segunda|terca|quarta|quinta|sexta|sabado|domingo)\w*(?:-feira)? (?:a|ate) (segunda|terca|quarta|quinta|sexta|sabado|domingo)/.exec(n);
  const order = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  if (range) {
    const from = order.indexOf(range[1]);
    const to = order.indexOf(range[2]);
    const out: number[] = [];
    for (let d = from; ; d = (d + 1) % 7) {
      out.push(d);
      if (d === to || out.length > 7) break;
    }
    return [...new Set(out)].sort((a, b) => a - b);
  }
  return WEEKDAY_WORDS.filter(([re]) => re.test(n)).map(([, d]) => d);
}
