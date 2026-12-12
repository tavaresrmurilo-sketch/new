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

export function findDate(n: string, today: string): { date: string; span: Span } | null {
  let m = /\bdepois de amanha\b/.exec(n);
  if (m) return { date: addDays(today, 2), span: { start: m.index, end: m.index + m[0].length } };
  m = /\b(hoje|amanha)\b/.exec(n);
  if (m) return { date: m[1] === "hoje" ? today : addDays(today, 1), span: { start: m.index, end: m.index + m[0].length } };
  m = /\b(?:(?:no|para o|pro)\s+)?dia\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b|\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(n);
  if (m) {
    const d = Number(m[1] ?? m[4]);
    const mo = Number(m[2] ?? m[5]);
    const yRaw = m[3] ?? m[6];
    let y = yRaw ? Number(yRaw.length === 2 ? `20${yRaw}` : yRaw) : Number(today.slice(0, 4));
    const pad = (x: number) => String(x).padStart(2, "0");
    let date = `${y}-${pad(mo)}-${pad(d)}`;
    if (!yRaw && date < today) {
      y += 1;
      date = `${y}-${pad(mo)}-${pad(d)}`;
    }
    const valid = mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && new Date(`${date}T12:00:00Z`).getUTCDate() === d;
    if (valid) return { date, span: { start: m.index, end: m.index + m[0].length } };
  }
  m = /\b(?:(?:na|no|nesta|neste|esta|este|proxima|proximo|para|pra)\s+)?(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira| feira)?\b/.exec(n);
  if (m) {
    const target = WEEKDAYS[m[1]];
    const diff = (target - weekdayOf(today) + 7) % 7;
    return { date: addDays(today, diff), span: { start: m.index, end: m.index + m[0].length } };
  }
  m = /\b(?:no |para o |pro )?dia\s+(\d{1,2})\b/.exec(n);
  if (m) {
    const d = Number(m[1]);
    const [y, mo] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
    for (let k = 0; k < 2; k++) {
      const yy = mo + k > 12 ? y + 1 : y;
      const mm = ((mo + k - 1) % 12) + 1;
      const date = `${yy}-${String(mm).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (new Date(`${date}T12:00:00Z`).getUTCDate() === d && date >= today) return { date, span: { start: m.index, end: m.index + m[0].length } };
    }
  }
  return null;
}

export function findTime(n: string): { time: string; span: Span } | null {
  const patterns = [
    /\b(?:as|a partir das|ate as|por volta das)\s+(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas)?\b/,
    /\b(\d{1,2}):(\d{2})\b/,
    /\b(\d{1,2})h(\d{2})?\b/,
  ];
  for (const re of patterns) {
    const m = re.exec(n);
    if (!m) continue;
    const h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    if (h > 23 || min > 59) continue;
    return { time: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`, span: { start: m.index, end: m.index + m[0].length } };
  }
  if (/\bmeio[- ]dia\b/.test(n)) {
    const m = /\b(?:ao )?meio[- ]dia\b/.exec(n)!;
    return { time: "12:00", span: { start: m.index, end: m.index + m[0].length } };
  }
  return null;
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
