import { guessMuscleGroup } from "./exercise-match";
import { cleanLoad, cleanReps, MAX_SETS, type SetSchemeEntry } from "./set-scheme";
import { columnKind, isUnitOf, readHeader, splitTitles, strip, type Column } from "./sheet-columns";

/**
 * Leitura de fichas de treino em texto (colado de outro app ou de uma planilha, tirado de um PDF ou
 * reconhecido numa foto), sem IA: títulos ("Treino A — Peito", dias da semana), tabelas com
 * cabeçalho, "4x10", "3 séries de 12", repetições e cargas por série ("12/10/8", "20/25/30 kg"),
 * descanso ("1'30", "90s") e observações. O resultado é sempre revisado pela pessoa antes de salvar.
 */

export type ParsedExercise = {
  name: string;
  scheme: SetSchemeEntry[];
  restSeconds: number | null;
  notes: string;
  /** Linha original, para a revisão. */
  source: string;
  /** O que conferir na ficha: algo faltou ou podia ser lido de outro jeito. */
  doubt: string | null;
  /** Linhas do texto de onde o exercício saiu (para a certeza da leitura e para voltar a elas). */
  lines: number[];
};

export type ParsedSheet = { name: string; focus: string; weekdays: number[]; exercises: ParsedExercise[] };
/** Linha com texto que não virou exercício, para a pessoa conferir. */
export type LooseLine = { text: string; line: number };
export type ParseResult = { sheets: ParsedSheet[]; unrecognized: LooseLine[] };

/* ------------------------------ Texto ------------------------------ */

/** Uma linha maior que isto não é de ficha (e não pode prender a leitura). */
const MAX_LINE = 1000;
const LIGATURES: Record<string, string> = { ﬀ: "ff", ﬁ: "fi", ﬂ: "fl", ﬃ: "ffi", ﬄ: "ffl" };

const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\ufe0f\u20e3]+/gu;

/** Linha limpa: "×" vira "x", aspas de tempo iguais, tabulações viram colunas, sem marcador de lista, emoji nem o negrito do WhatsApp. */
function clean(line: string): string {
  return line
    .slice(0, MAX_LINE)
    .normalize("NFC")
    // "1️⃣ Puxada": o número é marcador de lista.
    .replace(/(\d)\ufe0f?\u20e3\s*/g, "$1. ")
    .replace(/[ﬀ-ﬄ]/g, (c) => LIGATURES[c] ?? c)
    .replace(/[\u00ad\u200b-\u200f\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/[×✕✖]/g, "x")
    .replace(EMOJI, " ")
    .replace(/(\d)\s*\*\s*(?=\d)/g, "$1x")
    // Um vão maior no meio da frase não é uma coluna: "3 séries - | 8 repetições", "10 | a 12 repetições".
    .replace(/(\p{L})\s+[-·]\s*\|\s*(?=\d)/gu, "$1 - ")
    .replace(/(\d)\s*\|\s*(?=(?:a|até)\s\d)/g, "$1 ")
    // Espaços que faltaram: "Burpee4x12" e "3x12,30 kg" (mas "12x22,5kg" é uma carga).
    .replace(/([a-zà-ú]{3})(?=\d{1,2}\s*x\s*\d)/gi, "$1 ")
    .replace(/(\dx\d{1,3}),(?=(?!25|50|75)\d{2})/g, "$1, ")
    .replace(/(^|\s)_([^_]+)_(?=$|[\s.,:;])/g, "$1$2")
    .replace(/[–—−]/g, "-")
    .replace(/[’‘′´`]/g, "'")
    .replace(/[”“″]|''/g, '"')
    .replace(/\t/g, " | ")
    .replace(/\s+/g, " ")
    // "10- 12" é "10-12"; "4x10- 30kg", não.
    .replace(/(?<!\d)(\d{1,2})- (\d{1,2})(?![\d,.x]|\s*(?:kg|s\b|seg|min|x))/gi, (all, a: string, b: string) => (Number(b) > Number(a) && Number(b) <= 30 ? `${a}-${b}` : all))
    .trim()
    // Marcadores de lista; os do Word vêm como símbolos próprios da fonte (\uf0b7).
    .replace(/[\ue000-\uf8ff]/g, "•")
    .replace(/\*+/g, "")
    .replace(/^\s*(?:[•▪●◦·>»✓]\s*(?:\|\s*)?|-\s*(?!\|))+/, "")
    .replace(/^\(?\d{1,2}\s*[.):ºª°-]+\s*(?=[^\d\s|])(?!(?:s[ée]rie|feira|-?feira))/i, "")
    .trim();
}

/** Partes da linha separadas por colunas, traços soltos, vírgulas ou ponto e vírgula. */
const chunksOf = (text: string) => text.split(/\s*[|;·•]\s*|\s+-\s+|,(?!\d)\s*/).map((c) => c.trim());

/* ------------------------------ Duração, repetições e cargas ------------------------------ */

const SEC = String.raw`(?:segundos?|segs?(?![a-z])|s(?![a-zà-ú])|")`;
const MIN = String.raw`(?:minutos?|mins?(?![a-z])|m(?![a-zà-ú])|')`;
const DURATION = String.raw`(?:\d{1,2}:\d{2}|\d{1,3}(?:[.,]5)?\s*${MIN}(?:\s*(?:e\s*)?\d{1,2}(?!\d|\s*x)\s*${SEC}?)?|\d{1,3}\s*(?:-|a|até)\s*\d{1,3}\s*(?:${SEC}|${MIN})?|\d{1,3}\s*${SEC}?)`;

/** Segundos de "90", "90s", "1'30\"", "1 minuto e 30 segundos", "01:30". De um intervalo, vale o maior. */
export function secondsOf(raw: string, unit: "s" | "min" | null = null): number | null {
  const t = strip(raw).replace(/\s+/g, " ").trim();
  const cap = (n: number) => Math.min(600, Math.round(n));
  if (/^(?:sem|zero|nenhum)\b/.test(t)) return 0;
  let m = t.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) return cap(Number(m[1]) * 60 + Number(m[2]));
  // 1'30" numa foto perde o primeiro sinal: ninguém escreve 130 segundos assim.
  m = t.match(/^([1-5])(15|30|45)\s*(?:"|''|”)$/);
  if (m) return cap(Number(m[1]) * 60 + Number(m[2]));
  m = t.match(new RegExp(String.raw`^(\d{1,3})(?:[.,](5))?\s*${MIN}(?:\s*(?:e\s*)?(\d{1,2})\s*${SEC}?)?$`));
  if (m) return cap((Number(m[1]) + (m[2] ? 0.5 : 0)) * 60 + Number(m[3] ?? 0));
  m = t.match(new RegExp(String.raw`^\d{1,3}\s*(?:-|a|ate|/)\s*(\d{1,3}\s*(?:${SEC}|${MIN})?)$`));
  if (m) return secondsOf(m[1]!, unit);
  m = t.match(new RegExp(String.raw`^(\d{1,3})\s*(${SEC})?$`));
  if (!m) return null;
  const n = Number(m[1]);
  // Número puro: "descanso 2" são minutos; "descanso 60", segundos.
  return cap(m[2] ? n : unit === "min" || (unit === null && n > 0 && n <= 5) ? n * 60 : n);
}

const FAIL = String.raw`(?:at[ée]\s+(?:a\s+)?)?(?:falha|exaust[aã]o|m[aá]x(?:imo)?\b)(?:\s+de\s+repeti[cç][oõ]es)?`;
const REPS = [
  String.raw`\d{1,3}(?:-|\s*(?:a|à|até)\s*)\d{1,3}\s*(?:${SEC}|${MIN})`, // 20-30s
  String.raw`\d{1,2}'\s*\d{1,2}"?`, // 1'30"
  String.raw`\d{1,3}\s*(?:${SEC}|${MIN})`, // 40s, 1 min
  String.raw`\d{1,3}(?:\s*[/+]\s*\d{1,3})+`, // 12/10/8, 10+10
  String.raw`\d{1,3}(?:\s*-\s*\d{1,3}){2,}`, // 12-10-8
  String.raw`\d{1,3}(?:\s*,\s*\d{1,3}){2,}`, // 12, 10, 8
  String.raw`\d{1,3}(?:-|\s*(?:a|à|até)\s*)\d{1,3}(?!\d|[.,]\d|\s*(?:kg|quilo|kilo))`, // 8-10, 8 a 10
  String.raw`\d{1,3}\s-\s\d{1,2}(?!\d|[.,]\d|\s*(?:kg|quilo|kilo|s\b|seg|min|["']))`, // 8 - 10 (conferido em repsOf)
  String.raw`\d{1,3}`,
  FAIL,
].join("|");
const REP_WORD = String.raw`(?:repeti[cç](?:[oõ]es|[aã]o)|repet\b\.?|reps?\b\.?)`;
const SET_WORD = String.raw`(?:s[ée]ries?|sets?\b)`;

/** Uma série por item: "12/10/8" com 3 séries são três; com 4 séries, a última se repete; "8/10" com 3 é faixa. */
function repsOf(token: string, sets: number | null): string[] {
  const t = token.trim();
  if (new RegExp(`^${FAIL}$`, "i").test(t)) return [/m[aá]x/i.test(t) ? "máx" : "falha"];
  const list = t.split(/\s*[/,]\s*|\s*-\s*/).map((x) => x.trim());
  if (/^\d+(?:\s*[/,-]\s*\d+)+$/.test(t)) {
    if (list.length >= 3 || (list.length === sets && t.includes("/"))) return list;
    const [a, b] = list.map(Number) as [number, number];
    if (a < b && b <= a + 12) return [`${a}-${b}`];
    return / - /.test(t) ? [String(a)] : t.includes("/") ? list : [`${a}-${b}`];
  }
  return [timeReps(t) ?? cleanReps(t)];
}

/** Tempo escrito com aspas ou palavras: "40\"" → "40s", "1'30\"" → "90s", "20'" → "20 min". */
function timeReps(raw: string): string | null {
  const t = strip(raw).trim();
  const range = t.match(new RegExp(String.raw`^(\d{1,3})\s*(?:-|a|ate)\s*(\d{1,3})\s*(")$`));
  if (range) return `${range[1]}-${range[2]}s`;
  if (!new RegExp(String.raw`^\d{1,3}\s*(?:${SEC}|${MIN})(?:\s*\d{1,2}\s*${SEC}?)?$`).test(t)) return null;
  const minutes = t.match(new RegExp(String.raw`^(\d{1,3})\s*${MIN}$`));
  if (minutes) return `${minutes[1]} min`;
  const seconds = secondsOf(t);
  return seconds === null ? null : `${seconds}s`;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** A planilha troca "8-10" por uma data ("08/out", "8-out"): volta a ser 8-10. */
const undoDate = (cell: string) => cell.replace(/^(\d{1,2})[/-](jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\.?$/i, (_, d: string, m: string) => `${Number(d)}-${MONTHS.indexOf(m.toLowerCase()) + 1}`);

const NUM = String.raw`\d{1,3}(?:[.,]\d{1,2})?`;
const KG = String.raw`(?:kgs?\b|quilos?|kilos?)`;

type Found<T> = T & { from: number; to: number };
const found = <T,>(m: RegExpMatchArray, value: T): Found<T> => ({ ...value, from: m.index!, to: m.index! + m[0].length });

/** Cargas: "20kg", "20/25/30 kg", "carga 100/120", "30-35 kg". */
function loadsIn(text: string): Found<{ loads: number[] }> | null {
  const list =
    text.match(new RegExp(String.raw`(?:\b(?:carga|peso|kg)\b\s*[:=]?\s*)((?:${NUM}\s*${KG}?\s*[/;-]\s*)+${NUM})\s*${KG}?`, "i")) ??
    text.match(new RegExp(String.raw`((?:${NUM}\s*${KG}?\s*(?:[/;-]|,(?=\s)|\ba\b|\bat[ée]\b)\s*)+${NUM})\s*${KG}`, "i"));
  if (list) {
    const loads = list[1]!.split(/[/;-]|,\s|\ba\b|\bat[ée]\b/).map((v) => cleanLoad(v.replace(/[a-z]/gi, "")));
    if (loads.every((l) => l !== null)) return found(list, { loads: loads as number[] });
  }
  const one = text.match(new RegExp(String.raw`(?:\b(?:carga|peso)\b\s*[:=]?\s*)?(${NUM})\s*${KG}`, "i")) ?? text.match(new RegExp(String.raw`\b(?:carga|peso)\b\s*[:=]?\s*(${NUM})(?!\s*%)`, "i"));
  const load = one ? cleanLoad(one[1]) : null;
  return one && load !== null ? found(one, { loads: [load] }) : null;
}

const REST_WORD = String.raw`(?:tempo\s+de\s+)?(?:desc(?:ans(?:os?|e|a|ar|ando))?|intervalos?|interv|int|pausa|recupera[cç][aã]o|recup|rec|rest)\b\.?`;
const BETWEEN = String.raw`(?:\s*entre\s+(?:as\s+|cada\s+)?s[ée]ries?)?`;

/** Descanso: "desc 60s", "intervalo de 1 minuto e 30 segundos", "pausa 1:30", "90s de descanso". */
function restIn(text: string): Found<{ seconds: number }> | null {
  const before = text.match(new RegExp(String.raw`\b${REST_WORD}${BETWEEN}\s*(?:de\b|[:=-])?\s*(${DURATION})${BETWEEN}`, "i"));
  const m = before ?? text.match(new RegExp(String.raw`(${DURATION})\s*(?:de\s+)?(?:desc(?:anso)?|intervalo|pausa|rest)\b\.?${BETWEEN}`, "i"));
  const seconds = m ? secondsOf(m[1]!) : null;
  return m && seconds !== null ? found(m, { seconds }) : null;
}

/* ------------------------------ Séries e repetições ------------------------------ */

type Volume = Found<{ sets: number | null; reps: string[]; loads: number[] | null; doubt: string | null }>;

const SETS_UNKNOWN = "Número de séries não encontrado: confira (usamos 3).";
const REPS_UNKNOWN = "Repetições não encontradas: confira (usamos 10).";

/** Séries e repetições de um trecho: "4x10", "3x12/10/8", "4 séries de 10", "12x20kg 10x25kg", "3x falha", "20 min". */
function volumeIn(text: string): Volume | null {
  // Repetições e carga de cada série: "12x20kg 10x25kg 8x30kg" (ou "20kg x 12").
  const each = [...text.matchAll(new RegExp(String.raw`\b(\d{1,3})\s*x\s*(${NUM})\s*${KG}|(${NUM})\s*${KG}\s*x\s*(\d{1,3})\b(?!\s*x)`, "gi"))];
  if (each.length > 0 && each.every((m, i) => i === 0 || !/[a-zà-ú]{3}/i.test(text.slice(each[i - 1]!.index + each[i - 1]![0].length, m.index)))) {
    const last = each[each.length - 1]!;
    const loads = each.map((m) => cleanLoad(m[2] ?? m[3]) ?? 0);
    const reps = each.map((m) => m[1] ?? m[4]!);
    return { sets: each.length > 1 ? each.length : null, reps, loads, doubt: each.length > 1 ? null : SETS_UNKNOWN, from: each[0]!.index, to: last.index + last[0].length };
  }
  // Séries, repetições e carga: "4x10x30".
  const triple = text.match(new RegExp(String.raw`\b(\d{1,2})\s*x\s*(\d{1,3})\s*x\s*(${NUM})\s*${KG}?`, "i"));
  if (triple) return found(triple, { sets: Number(triple[1]), reps: [triple[2]!], loads: [cleanLoad(triple[3]) ?? 0], doubt: null });
  // Blocos somados: "2x15 + 2x12".
  const sum = text.match(/\b\d{1,2}\s*x\s*\d{1,3}(?:\s*(?:\+|e|,)\s*\d{1,2}\s*x\s*\d{1,3})+\b/i);
  if (sum) {
    const reps = [...sum[0].matchAll(/(\d{1,2})\s*x\s*(\d{1,3})/gi)].flatMap((m) => Array.from({ length: Number(m[1]) }, () => m[2]!));
    if (reps.length <= MAX_SETS) return found(sum, { sets: reps.length, reps, loads: null, doubt: null });
  }
  const by = text.match(new RegExp(String.raw`\b(\d{1,2})(?:\s*(?:-|a|ou)\s*(\d{1,2}))?\s*x\s*\(?\s*(${REPS})\s*\)?(?:\s*${REP_WORD})?`, "i"));
  if (by) return withSets(by, by[1]!, by[2], by[3]!);
  const series = text.match(new RegExp(String.raw`\b(\d{1,2})(?:\s*(?:-|a|ou)\s*(\d{1,2}))?\s*${SET_WORD}\s*(?:de\b|com\b|e\b|x|[-,:|/·•])?\s*(${REPS})\s*(?:${REP_WORD})?`, "i"));
  if (series) return withSets(series, series[1]!, series[2], series[3]!);
  const inverse = text.match(new RegExp(String.raw`\b(${REPS})\s*${REP_WORD}\s*(?:em\b|por\b|x|[-,:|/·•])?\s*(\d{1,2})\s*${SET_WORD}`, "i"));
  if (inverse) return withSets(inverse, inverse[2]!, undefined, inverse[1]!);
  const onlyReps = text.match(new RegExp(String.raw`\b(${REPS})\s*${REP_WORD}`, "i"));
  if (onlyReps) {
    const reps = repsOf(onlyReps[1]!, null);
    return found(onlyReps, { sets: reps.length > 1 ? reps.length : null, reps, loads: null, doubt: reps.length > 1 ? null : SETS_UNKNOWN });
  }
  const pyramid = text.match(/(?<![\d/.-])\d{1,2}(?:\s*\/\s*\d{1,2}){2,}(?![\d/.-])|(?<![\d/.-])\d{1,2}(?:-\d{1,2}){2,}(?![\d/.-])/);
  if (pyramid) {
    const reps = repsOf(pyramid[0], null);
    return found(pyramid, { sets: reps.length, reps, loads: null, doubt: null });
  }
  const onlySets = text.match(new RegExp(String.raw`\b(\d{1,2})\s*${SET_WORD}\b(?:\s*(${FAIL}))?`, "i"));
  if (onlySets) return found(onlySets, { sets: Number(onlySets[1]), reps: [onlySets[2] ? "falha" : "10"], loads: null, doubt: onlySets[2] ? null : REPS_UNKNOWN });
  const time = text.match(new RegExp(String.raw`\b\d{1,3}\s*(?:${MIN}|${SEC})(?:\s*\d{1,2}\s*${SEC})?`, "i"));
  if (time) {
    const reps = timeReps(time[0]);
    if (reps) return found(time, { sets: reps.endsWith("min") ? 1 : null, reps: [reps], loads: null, doubt: reps.endsWith("min") ? null : SETS_UNKNOWN });
  }
  return null;
}

function withSets(m: RegExpMatchArray, first: string, second: string | undefined, token: string): Volume {
  let sets = Number(second ?? first);
  let doubt = second ? `A ficha diz ${first} a ${second} séries: usamos ${second}.` : null;
  let reps = repsOf(token, sets);
  // "15x3": ninguém faz 15 séries de 3; é 3 séries de 15.
  if (!second && sets > 8 && /^\d$/.test(token) && Number(token) <= 6) {
    doubt = `A ficha diz ${first}x${token}: lemos ${token} séries de ${first}.`;
    reps = [first];
    sets = Number(token);
  }
  return found(m, { sets, reps, loads: null, doubt });
}

/** Faixa de cargas com menos valores que séries ("30-35 kg" em 4 séries): vale a menor; a faixa vai para as observações. */
function schemeFrom(sets: number, reps: string[], loads: Array<number | null>): SetSchemeEntry[] {
  return Array.from({ length: Math.min(MAX_SETS, Math.max(1, sets)) }, (_, i) => ({
    reps: reps[i] ?? reps[reps.length - 1] ?? "10",
    loadKg: loads[i] ?? loads[loads.length - 1] ?? null,
  }));
}

/* ------------------------------ Títulos e dias ------------------------------ */

const WEEKDAYS: Array<[RegExp, number]> = [
  [/\bdom(?:ingos?)?\b/, 0],
  [/\bseg(?:undas?)?\b|\b2a?-? ?feira/, 1],
  [/\bter(?:cas?)?\b|\b3a?-? ?feira/, 2],
  [/\bqua(?:rtas?)?\b|\b4a?-? ?feira/, 3],
  [/\bqui(?:ntas?)?\b|\b5a?-? ?feira/, 4],
  [/\bsex(?:tas?)?\b|\b6a?-? ?feira/, 5],
  [/\bsab(?:ados?)?\b/, 6],
];
const DAY_WORDS = /\b(?:domingos?|dom|segundas?|seg|ter[cç]as?|ter|quartas?|qua|quintas?|qui|sextas?|sex|s[áa]bados?|s[áa]b|[2-6][ªº]?)(?:\s*-?\s*feiras?)?\b/gi;

function weekdaysIn(text: string): number[] {
  let t = strip(text).replace(/(?<=\b[2-6])[ªº]/g, "a");
  // "2ª e 5ª-feira": o "feira" vale para todos os números.
  if (/feira/.test(t)) t = t.replace(/\b([2-6])a\b(?!\s*-?\s*feira)/g, "$1a feira");
  return WEEKDAYS.filter(([re]) => re.test(t)).map(([, d]) => d);
}

const GROUP_WORDS =
  "peitos?|peitoral|peitorais|costas?|dorsal|dorsais|ombros?|deltoides?|trapezio|biceps|triceps|bracos?|antebracos?|pernas?|coxas?|quadriceps|posterior(?:es)?|isquiotibiais|gluteos?|panturrilhas?|gemeos|adutor(?:es)?|abdutor(?:es)?|abdomen|abdominais|core|lombar|inferior(?:es)?|superior(?:es)?|membros?|full ?body|corpo|todo|inteiro|cardio|aerobicos?|funcional|mobilidade|alongamentos?|aquecimento|empurrar|puxar|push|pull|legs?|lower|upper|completo|geral|iniciante|intermediario|avancado|hipertrofia|musculacao|de|do|da|dos|das|e|com|a";
const ONLY_GROUPS = new RegExp(`^(?:(?:${GROUP_WORDS})(?:[\\s,/+&().:|-]+|$))+$`);
/** Linha só com grupos musculares ("PEITO E TRÍCEPS"): foco do treino ou divisão dentro da ficha. */
const isGroup = (text: string) => ONLY_GROUPS.test(strip(text)) && /[a-z]{4}/.test(strip(text));

type Heading = { key: string | null; name: string; focus: string; weekdays: number[] };
const TITLE_WORD = String.raw`(treino|ficha|rotina|dia|divis[aã]o|s[ée]rie|programa|sess[aã]o|workout|day)`;
// As letras depois do H só valem separadas da palavra: "Treino X" é um título, "Séries: 3" não é a "Série S".
const TITLED = new RegExp(String.raw`^${TITLE_WORD}(?:\s*[:\-–]?\s*(?:n[º°o.]*\s*)?["']?([a-h]|[1-9]|i{1,3}|iv|v)|\s*[:\-–\s]\s*["']?([i-z]))["']?(?=$|[\s.,:;|()\-•·/&])(?!\s*(?:x\s*\d|/\s*\d))`, "i");
const LETTERED = /^([a-h])\s*[)\-:.]\s+(?=\S)/i;

const tidyFocus = (text: string) =>
  text
    .replace(/\(\s*\)/g, " ")
    .replace(/^[\s\-:|•·,;.()]+|[\s\-:|•·,;(]+$/g, "")
    .replace(/\s+/g, " ")
    .replace(/^\((.*)\)$/, "$1")
    .replace(/^([^()]*)\)$/, "$1")
    .slice(0, 160)
    .trim();

/** Tira os dias da semana de um título ("Peito (seg e qui)" → "Peito"). */
const withoutDays = (text: string) => tidyFocus((/feira/i.test(text) ? text.replace(/\b([2-6])\s?[ªº](?!\s*-?\s*feira)/g, "$1ª feira") : text).replace(/\(([^)]*)\)/g, (all, inner: string) => (weekdaysIn(inner).length > 0 ? " " : all)).replace(DAY_WORDS, (w) => (weekdaysIn(w).length > 0 ? "\u0000" : w)).replace(/\u0000(?:\s*(?:e|a|,|\/|-|&)\s*\u0000)*/g, " "));

/**
 * Título de ficha: "Treino A", "FICHA B - Costas", "TREINO: C", "A) Pernas", "Dia 2: Superiores",
 * "Segunda-feira — Peito", "Treino de quarta: pernas". Com séries na linha, é exercício.
 */
export function headingOf(raw: string): Heading | null {
  const line = clean(raw).replace(/\s*\|\s*/g, " - ");
  if (line.length > 120 || !/[a-zà-ú0-9]/i.test(line) || new RegExp(String.raw`\d\s*x\s*\d|\d\s*${SET_WORD}|\d\s*${REP_WORD}|${KG}`, "i").test(line)) return null;
  const weekdays = weekdaysIn(line);
  // "Segunda: Treino A - Peito": o dia vem antes do título.
  const body = weekdays.length > 0 ? line.replace(/^(?:[^\s:-]+(?:-feira)?\s*(?:e|,|\/|-|:)*\s*){1,4}?(?=(?:treino|ficha)\s)/i, (lead) => (weekdaysIn(lead).length > 0 ? "" : lead)) : line;
  const titled = body.match(TITLED);
  if (titled) {
    const word = strip(titled[1]!);
    const mark = (titled[2] ?? titled[3])!;
    const rest = body.slice(titled[0].length);
    // "Treino a cada dois dias" não é o Treino A; "Série 1" é uma série, não uma ficha.
    const lowercase = /^[a-z]$/.test(mark) && /^\s+[a-zà-ú]/i.test(rest);
    if (!lowercase && !(word === "serie" && /\d/.test(mark)) && !(word === "dia" && /^\s*(?:\/|de\s)/.test(rest))) {
      const prefix = word === "ficha" ? "Ficha" : word === "dia" || word === "day" ? "Dia" : "Treino";
      return { key: mark.toUpperCase(), name: `${prefix} ${mark.toUpperCase()}`, focus: withoutDays(rest), weekdays };
    }
  }
  const lettered = body.match(LETTERED);
  if (lettered && (/^[A-H]/.test(body) || isGroup(body.slice(lettered[0].length)))) {
    const mark = lettered[1]!.toUpperCase();
    return { key: mark, name: `Treino ${mark}`, focus: withoutDays(body.slice(lettered[0].length)), weekdays };
  }
  // Só dias da semana, com ou sem o foco: "SEGUNDA", "Seg e qui - Peito", "Treino de quarta-feira: pernas".
  if (weekdays.length > 0 && !/\d{2}|\d\s*[:h]/.test(line.replace(/\d\s*[ªa]?\s*-?\s*feira/gi, ""))) {
    const lead = strip(line).replace(/^(?:treino|ficha|dia)s?\s+(?:de\s+|da\s+)?/, "");
    const starts = /^(?:domingo|dom|segunda|seg|terca|ter|quarta|qua|quinta|qui|sexta|sex|sabado|sab|[2-6]\s*[ªa]?\s*-?\s*feira)\b/.test(lead);
    const focus = withoutDays(line.replace(/^(?:treino|ficha|dia)s?\s+(?:de\s+|da\s+)?/i, "")).replace(/^feiras?\b[\s:-]*/i, "");
    if (starts && (focus === "" || isGroup(focus) || /[-:(]/.test(line))) return { key: null, name: "", focus, weekdays };
  }
  // "TREINO DE PEITO", "Treino superior".
  const themed = line.match(/^(?:treino|ficha)\s+(?:de\s+|do\s+|da\s+|para\s+)?(.+)$/i);
  if (themed && isGroup(themed[1]!)) return { key: null, name: "", focus: tidyFocus(themed[1]!), weekdays: [] };
  return null;
}

/** Volume que vale para a ficha toda: "Treino A - 3x12" (os nomes vêm embaixo) ou "Circuito: 3 voltas". */
type SharedVolume = { sets: number; reps: string[] | null };
const ROUNDS = /\b(\d{1,2})\s*(?:x\s*)?(?:voltas?|rounds?|rodadas?|passagens?)\b/i;

function sharedVolume(line: string): { heading: Heading | null; volume: SharedVolume } | null {
  const rounds = line.match(ROUNDS);
  const m = rounds ? { from: rounds.index!, to: rounds.index! + rounds[0].length, sets: Number(rounds[1]), reps: null } : volumeIn(line);
  if (!m || !m.sets) return null;
  const rest = `${line.slice(0, m.from)} ${line.slice(m.to)}`.replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/^[\s\-:|·•,;]+|[\s\-:|·•,;]+$/g, "");
  const heading = headingOf(rest);
  const general = /^(?:circuito|todos?(?:\s+os\s+exerc[ií]cios)?|exerc[ií]cios|em\s+todos|geral|s[ée]ries|para\s+todos)?$/i.test(rest);
  return heading || (general && (rounds || rest !== "")) ? { heading, volume: { sets: Math.min(MAX_SETS, m.sets), reps: m.reps } } : null;
}

/* ------------------------------ Exercícios ------------------------------ */

const LABELS = String.raw`(?:${SET_WORD}|${REP_WORD}|cargas?|pesos?|descansos?|intervalos?|tempo|obs(?:erva[cç](?:[aã]o|[oõ]es))?)`;

function tidyName(raw: string): string {
  const name = raw
    .replace(/\s*\|\s*/g, " ")
    .replace(new RegExp(String.raw`(?:^|\s)${LABELS}\s*[:=]?\s*$`, "i"), "")
    .replace(/\b(?:obs|observa[cç][aã]o)\b.*$/i, "")
    .replace(/^\(?(?:\d{1,2}\s*[.,):ºª°-]+|\d{3}\.)\s*(?=\D)/, "")
    .replace(/^[\s\-:·•,;.*!]+|[\s\-:·•,;*!]+$/g, "")
    .replace(/\(\s*\)?\s*$/, "")
    .replace(/^(?:de|do|da|com|em|na|no|exerc[ií]cio:?)\s+/i, "")
    .replace(/^(?:aquecimento|cardio|aer[oó]bico|finaliza[cç][aã]o)\s*:\s*(?=\S)/i, "")
    // O número das séries se perdeu na leitura e a palavra grudou no nome.
    .replace(/(\S{3,})\s+(?:\d{1,2}\s+)?s[ée]ries?\b.*$/i, "$1")
    .replace(/\s+(?:de|do|da|com|em|na|no|por|e|x)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return name.charAt(0).toUpperCase() + name.slice(1, 80);
}

/** "Bi-set: rosca direta 3x12 + tríceps corda 3x12": a técnica vai para as observações dos exercícios. */
const METHOD = /^((?:bi|tri|drop|super)[\s-]?(?:set|s[ée]rie)s?|superset|giant ?set|conjugad[oa]s?|combinad[oa]s?|rest[\s-]?pause)\s*(?:\d{1,2}\s*)?[:-]\s*(?=\S)/i;
function withMethod(line: string, read: (rest: string) => ParsedExercise[] | null): ParsedExercise[] | null {
  const m = line.match(METHOD);
  const list = read(m ? line.slice(m[0].length) : line);
  return m && list ? list.map((e) => ({ ...e, notes: [m[1]!, e.notes].filter(Boolean).join(" · ").slice(0, 500) })) : list;
}

/** Observações: o que sobrou da linha, sem rótulos nem separadores soltos. */
const tidyNotes = (parts: string[]) =>
  parts
    .map((p) =>
      p
        .replace(/\b(?:obs(?:erva[cç](?:[aã]o|[oõ]es))?)\s*[:.]?/gi, " ")
        .replace(new RegExp(String.raw`${LABELS}\s*[:=]\s*(?=$|-)`, "gi"), " ")
        .replace(/\(\s*\)/g, " ")
        .replace(/\s+/g, " ")
        .replace(/^[\s\-:|·•,;]+|[\s\-:|·•,;]+$/g, "")
        .replace(/^\(([^()]*)\)?$/, "$1")
        .replace(/^([^()]*)\)$/, "$1")
        .replace(/^(?:com|de|e|por)$/i, "")
        .trim(),
    )
    .filter((p) => /[a-zà-ú0-9]/i.test(p))
    .join(" · ")
    .slice(0, 500);

/** Tem palavra que possa ser nome de exercício (e não só unidades: "60 seg", "12 reps")? */
const UNITS = new RegExp(String.raw`\b(?:segundos?|segs?|minutos?|mins?|kgs?|quilos?|${REP_WORD}|${SET_WORD}|cada|por|lado|ate|at[ée]|falha)(?![a-zà-ú])`, "gi");
const hasName = (text: string) => /[a-zà-ú]{3}/i.test(text.replace(UNITS, " "));
const knownMovement = (text: string) => guessMuscleGroup(text).muscleGroup !== "corpo_todo";

/** "Séries: 4  Repetições: 12  Carga: 50 kg": tira os rótulos e devolve "4x12", na ordem que o app escreveu. */
function joinLabeled(line: string): string {
  const sets = line.match(new RegExp(String.raw`(?:n[º°o.]*\s*(?:de\s+)?)?${SET_WORD}\s*[:=]\s*(\d{1,2})(?![\d]|\s*x)`, "i"));
  const reps = line.match(new RegExp(String.raw`${REP_WORD}\s*[:=]\s*(${REPS})`, "i"));
  if (!sets && !reps) return line;
  const at = Math.min(sets?.index ?? Infinity, reps?.index ?? Infinity);
  let out = line;
  for (const m of [sets, reps]) if (m) out = out.replace(m[0], " | ");
  const volume = sets && reps ? `${sets[1]}x${reps[1]}` : sets ? `${sets[1]} séries` : `${reps![1]} repetições`;
  return `${line.slice(0, at)}| ${volume} |${out.slice(at)}`.replace(/(?:\s*\|\s*)+/g, " | ").trim();
}

/** Linha sem cabeçalho com um valor por coluna: "Supino reto | 4 | 10 | 20 | 60". */
function plainRow(cells: string[]): string | null {
  const [name, ...values] = cells;
  if (!name || !hasName(name) || volumeIn(name) || !/^\d{1,2}$/.test(values[0] ?? "")) return null;
  const reps = undoDate(values[1] ?? "");
  if (!new RegExp(`^(?:${REPS})$`, "i").test(reps)) return null;
  const load = values[2] ? (/^[\d.,/;\s-]+$/.test(values[2]) && /\d/.test(values[2]) ? `${values[2]} kg` : values[2]) : "";
  const rest = values[3] && secondsOf(values[3]) !== null ? `descanso ${values[3]}` : (values[3] ?? "");
  return [name, `${values[0]}x${reps}`, load, rest, ...values.slice(4)].filter(Boolean).join(" | ");
}

/** Um exercício a partir do texto (null quando não há séries, repetições ou tempo, ou falta o nome). */
function asExercise(line: string): ParsedExercise | null {
  const cells = line.split(/\s*\|\s*/);
  // Número do exercício em coluna própria: "1 | Supino reto | 4 | 10".
  if (cells.length > 2 && /^\d{1,2}[.)ºª°]?$/.test(cells[0]!) && hasName(cells[1] ?? "")) cells.shift();
  const text = plainRow(cells) ?? joinLabeled(cells.filter(Boolean).join(" | "));
  const rest = restIn(text);
  const free = rest ? `${text.slice(0, rest.from)}${" ".repeat(rest.to - rest.from)}${text.slice(rest.to)}` : text;
  const volume = volumeIn(free);
  if (!volume) return null;
  const blank = (s: string, r: { from: number; to: number }) => `${s.slice(0, r.from)} | ${" ".repeat(Math.max(0, r.to - r.from - 3))}${s.slice(r.to)}`;
  const noVolume = blank(free, volume);
  const loads = volume.loads ? null : loadsIn(noVolume);
  const bare = loads ? blank(noVolume, loads) : noVolume;
  const start = Math.min(volume.from, loads?.from ?? Infinity, rest?.from ?? Infinity);
  let name = tidyName(bare.slice(0, start));
  let notes: string[];
  let restSeconds = rest?.seconds ?? null;
  const chunks = (s: string) => chunksOf(s).filter(Boolean);
  const after = chunks(bare.slice(start));
  if (hasName(name) && !(isGroup(name) && after.some(knownMovement))) notes = after;
  else {
    // As séries vieram antes: "4 séries de 12 repetições de cadeira extensora com 30 kg", "Aquecimento: 5 min de bike".
    const at = Math.max(0, after.findIndex((c) => hasName(c)));
    name = tidyName(after[at] ?? "");
    notes = after.filter((_, i) => i !== at);
    if (!hasName(name)) return null;
  }
  // Um tempo sozinho entre separadores é o descanso: "4x10 | 40 kg | 60 seg".
  if (restSeconds === null) {
    const at = notes.findIndex((c) => new RegExp(`^${DURATION}$`, "i").test(c) && (/[a-z"':]/i.test(c) || Number(c) >= 20) && secondsOf(c) !== null);
    if (at >= 0) restSeconds = secondsOf(notes.splice(at, 1)[0]!);
  }
  const sets = volume.sets ?? 3;
  let values: Array<number | null> = volume.loads ? volume.loads.map((l) => l || null) : (loads?.loads ?? []);
  if (values.length === 2 && sets !== 2) {
    notes.push(`${String(values[0]).replace(".", ",")}-${String(values[1]).replace(".", ",")} kg`);
    values = [Math.min(values[0]!, values[1]!)];
  }
  return { name, scheme: schemeFrom(sets, volume.reps, values), restSeconds, notes: tidyNotes(notes), source: line.slice(0, 300), doubt: volume.doubt, lines: [] };
}

/** Há um exercício completo neste texto (nome e "4x10")? Usado para separar treinos lado a lado na página. */
export const looksLikeExercise = (text: string) => /[a-zà-ú]{3}.*\d\s*(?:x\s*(?:\d|falha|m[aá]x)|s[ée]ries)/i.test(text) && asExercise(clean(text)) !== null;

/** Palavras que qualificam a série, e não dão nome a um exercício: "cada perna", "cadência lenta". */
const QUALIFIER =
  /^(?:(?:cada|por|lados?|pernas?|bra[cç]os?|m[aã]os?|total|lent[oa]|controlad[oa]|cad[êe]ncia|velocidade|r[áa]pid[oa]|leve|moderad[oa]|pesad[oa]|intenso|carga|drop|set|bi|tri|rest|pause|pir[âa]mide|isometria|falha|at[ée]|alternad[oa]|unilateral|com|de|na|no|em|e|a|o|as|os|s[ée]ries|repeti[cç][oõ]es|progress[ãa]o|[úu]ltima|m[aá]xim[oa])(?:\s+|$))*$/i;

/** Só números e rótulos (o nome do exercício está na linha de cima): "4x10 40kg", "Séries: 4". */
function infoOnly(line: string): boolean {
  if (!/\d|falha|m[aá]x/i.test(line) || headingOf(line)) return false;
  // Só os valores, um por coluna: "3 | 12 | - | 01:00".
  const values = line.split("|").map((v) => v.trim()).filter(Boolean);
  if (values.length >= 2 && /^\d{1,2}$/.test(values[0]!) && values.every((v) => /^(?:-|\d{1,3}(?:[\s.,:'"/ax-]*\d{1,3})*\s*(?:kg|s|seg|min|['"])?)$/i.test(v))) return true;
  const text = joinLabeled(line);
  let left = text;
  for (const find of [restIn, volumeIn, loadsIn] as const) {
    const m = find(left);
    if (m) left = `${left.slice(0, m.from)} ${left.slice(m.to)}`;
  }
  if (left === text) return false;
  const words = left.replace(new RegExp(LABELS, "gi"), " ").replace(UNITS, " ").replace(/[^a-zà-ú\s]/gi, " ").replace(/\b(?:min|seg|kg|s|m)\b/gi, " ").trim();
  return !hasName(words) || QUALIFIER.test(words.replace(/\s+/g, " "));
}

const NOISE =
  /^(?:alun[oa]|nome|prof(?:essora?)?|instrutora?|personal|treinador|cref|data|in[ií]cio|t[ée]rmino|fim|validade|vencimento|objetivo|idade|sexo|altura|imc|telefone|tel|whats\w*|celular|e-?mail|matr[ií]cula|academia|unidade|p[áa]g(?:ina)?|gerado|impresso|emitido|assinatura|legenda)\b/i;
/** Dados do aluno, da academia e do arquivo: não são exercícios e não precisam de conferência. */
const isNoise = (line: string) => NOISE.test(line) || /https?:|www\.|\S+@\S+\.\S+|\(\d{2}\)\s*\d{4}/.test(line) || !hasName(line) || columnKind(line) !== null;

const looksLikeName = (line: string) => hasName(line) && line.length <= 80 && !isNoise(line) && !/[.!?]$/.test(line) && !headingOf(line) && !/^(?:obs|observa[cç][aã]o|nota|dica)\b/i.test(line);

/** Vários exercícios na mesma linha: "Supino 4x10, crucifixo 3x12, tríceps corda 3x15". */
function splitMany(line: string): string[] | null {
  const marks = [...line.matchAll(/\d{1,2}\s*x\s*\d{1,3}(?:\s*(?:-|a)\s*\d{1,3})?(?:\s*(?:kg|s|seg|min)\b)?/gi)];
  if (marks.length < 2) return null;
  const parts: string[] = [];
  let from = 0;
  for (const [i, m] of marks.entries()) {
    if (!hasName(line.slice(i === 0 ? 0 : marks[i - 1]!.index + marks[i - 1]![0].length, m.index))) return null;
    const next = marks[i + 1];
    // O texto entre uma série e a próxima: o fim da frase (vírgula, ponto e vírgula, barra) separa os exercícios.
    const tail = next ? line.slice(m.index + m[0].length, next.index) : "";
    const at = tail.search(/[,;/|+]|\se\s/);
    if (next && at < 0) return null;
    const to = next ? m.index + m[0].length + at : line.length;
    parts.push(line.slice(from, to));
    from = next ? to + (tail.slice(at).match(/^(?:[,;/|+]|\se\s)/)?.[0].length ?? 1) : to;
  }
  return parts.map((p) => p.trim());
}

/* ------------------------------ Tabelas com cabeçalho ------------------------------ */

const EMPTY = /^(?:-+|x|n\/?a|normal|n[aã]o|sem)?$/i;

type RowResult = { exercise: ParsedExercise } | { nextSet: SetSchemeEntry } | { sheet: string } | null;

/** Linha da tabela → exercício, pelos títulos das colunas. `card`: nome que veio na linha de cima do cartão. */
/**
 * Coluna com o título ilegível (foto) e valor com unidade: "90s" é o descanso e "40kg", a carga; os
 * números logo depois das séries são as repetições. Só quando a tabela não tem outra coluna para isso.
 */
function guessColumns(columns: Column[], cells: string[]): Column[] {
  const has = (kind: Column["kind"]) => columns.some((c) => c.kind === kind);
  return columns.map((c, i) => {
    const unreadable = c.kind === "obs" && columnKind(c.title) === null && c.title.replace(/[^\p{L}]/gu, "").length <= 4 && !/^(?:tut|rir|rpe|iso|cad)/i.test(c.title);
    const value = (cells[i] ?? "").trim();
    if (!unreadable || !value) return c;
    if (!has("carga") && /^\d{1,3}(?:[.,]\d{1,2})?\s*kg$/i.test(value)) return { ...c, kind: "carga" };
    if (!has("descanso") && /^\d{1,3}\s*(?:s|seg|segs|min|'|")$/i.test(value)) return { ...c, kind: "descanso" };
    if (!has("reps") && !has("volume") && columns[i - 1]?.kind === "series" && new RegExp(`^(?:${REPS})$`, "i").test(value)) return { ...c, kind: "reps" };
    return c;
  });
}

/** Número lido como letra numa coluna de números ("so" é 50, "lo" é 10). */
const LETTERS_AS_DIGITS: Record<string, string> = { s: "5", o: "0", l: "1", i: "1", z: "2", b: "8", g: "9" };
const asDigits = (value: string) => (/^[solizbg]{2,3}$/i.test(value) ? [...value.toLowerCase()].map((c) => LETTERS_AS_DIGITS[c]).join("") : null);

function fromRow(titled: Column[], raw: string[], card: string | null, line: string): RowResult {
  const columns = guessColumns(titled, raw);
  let misread: string | null = null;
  const cells = raw.map((value, i) => {
    const digits = ["carga", "reps", "descanso"].includes(columns[i]?.kind ?? "") ? asDigits(value.trim()) : null;
    if (digits) misread = `“${value.trim()}” foi lido como ${digits}: confira.`;
    return digits ?? value;
  });
  const all = (kind: Column["kind"]) => columns.flatMap((c, i) => (c.kind === kind && cells[i] ? [{ column: c, value: undoDate(cells[i]!.trim()) }] : []));
  const first = (kind: Column["kind"]) => all(kind)[0] ?? null;
  const name = tidyName(first("nome")?.value ?? card ?? "");
  const loadsRaw = first("carga")?.value ?? "";
  const rest = first("descanso");
  const notes = all("obs").flatMap(({ column, value }) => {
    if (EMPTY.test(value)) return [];
    // Coluna diferente das de sempre ("Cadência", "RIR"): o título explica o valor.
    return [columnKind(column.title) === "obs" ? value : `${column.title} ${value}`];
  });
  let loads: Array<number | null> = [];
  if (/\d/.test(loadsRaw)) {
    const parts = loadsRaw.split(/\s*[/;]\s*|\s*-\s*|,\s+/).map((v) => (/^\D*\d{1,3}(?:[.,]\d{1,2})?\s*(?:kgs?|quilos?|kilos?|k)?\s*(?:cada.*|\(.*)?$/i.test(v) && !/placa|n[ií]vel|barra|furo|%/i.test(v) ? cleanLoad(v) : null));
    if (parts.every((p) => p !== null)) loads = parts;
    else notes.push(loadsRaw);
    const extra = loadsRaw.match(/(cada.*|\(.*\))$/i)?.[1];
    if (extra && loads.length > 0) notes.push(extra);
  } else if (!EMPTY.test(loadsRaw)) notes.push(loadsRaw);
  const restSeconds = rest ? secondsOf(rest.value, rest.column.unit) : null;
  if (rest && restSeconds === null && !EMPTY.test(rest.value)) notes.push(rest.value);
  const finish = (sets: number, reps: string[], own: Array<number | null>, doubt: string | null): RowResult => {
    let values = own.length > 0 ? own : loads;
    if (values.length === 2 && sets !== 2) {
      notes.push(`${values.map((v) => String(v).replace(".", ",")).join("-")} kg`);
      values = [Math.min(values[0] ?? 0, values[1] ?? 0) || null];
    }
    if (!hasName(name)) return null;
    return { exercise: { name, scheme: schemeFrom(sets, reps, values), restSeconds, notes: tidyNotes(notes), source: line.slice(0, 300), doubt: doubt ?? misread, lines: [] } };
  };

  // Uma coluna por série: "12x20kg", "12 (20kg)", "12".
  const each = all("serie").map(({ value }) => ({ value, volume: volumeIn(value), load: loadsIn(value) }));
  if (each.length > 0) {
    const reps = each.map((e) => (e.volume?.loads ? e.volume.reps[0]! : repsOf(e.value.match(new RegExp(REPS, "i"))?.[0] ?? "10", 1)[0]!));
    return finish(each.length, reps, each.some((e) => e.load) ? each.map((e) => e.volume?.loads?.[0] ?? e.load?.loads[0] ?? null) : [], null);
  }
  // Uma coluna por semana, com as séries de cada uma: vale a primeira; as outras vão para as observações.
  const weeks = columns.some((c) => ["series", "reps", "volume"].includes(c.kind)) ? [] : all("semana").filter(({ value }) => volumeIn(value));
  if (weeks.length > 0) {
    const volume = volumeIn(weeks[0]!.value)!;
    notes.unshift(...weeks.slice(1).map(({ column, value }) => `${column.title}: ${value}`));
    return finish(volume.sets ?? 3, volume.reps, volume.loads ?? [], weeks.length > 1 ? `As séries mudam a cada semana: usamos ${weeks[0]!.column.title}.` : volume.doubt);
  }
  const setsRaw = first("series")?.value ?? "";
  const repsRaw = first("reps")?.value ?? "";
  const timeRaw = first("tempo")?.value ?? "";
  const volumeRaw = first("volume")?.value ?? ([setsRaw, repsRaw].find((v) => /\dx\d|\d\s*x\s*(?:\d|falha|m[aá]x)/i.test(v)) ?? "");
  const volume = volumeRaw ? volumeIn(volumeRaw) : null;
  if (volume) return finish(volume.sets ?? 3, volume.reps, volume.loads ?? [], volume.doubt);
  const token = repsRaw.match(new RegExp(REPS, "i"))?.[0] ?? (timeRaw.match(/\d/) ? timeRaw : null);
  const range = setsRaw.match(/^(\d{1,2})\s*(?:-|a|ou|\/)\s*(\d{1,2})/i);
  const sets = Number(range?.[2] ?? setsRaw.match(/\d{1,2}/)?.[0] ?? NaN);
  if (!token && Number.isNaN(sets)) {
    // Sem séries na linha: o volume pode estar no próprio nome ("Supino reto 4x10").
    const inline = name ? asExercise([name, ...cells.filter((_, i) => columns[i]?.kind !== "nome" && columns[i]?.kind !== "fora")].filter(Boolean).join(" | ")) : null;
    if (inline) return { exercise: inline };
    return first("ficha") && !name ? { sheet: first("ficha")!.value } : null;
  }
  const timed = !repsRaw && timeRaw ? (timeReps(/[a-z"']/i.test(timeRaw) ? timeRaw : `${timeRaw}${first("tempo")!.column.unit ?? (Number(timeRaw) <= 60 && !setsRaw ? "min" : "s")}`) ?? timeRaw) : null;
  const reps = timed ? [timed] : token ? repsOf(token, Number.isNaN(sets) ? null : sets) : ["10"];
  // Uma linha por série, com o nome só na primeira: "Supino | 1 | 12 | 20", " | 2 | 10 | 25".
  if (!first("nome") && !card && !Number.isNaN(sets)) return { nextSet: { reps: reps[0]!, loadKg: loads[0] ?? null } };
  const doubt = !token ? REPS_UNKNOWN : range ? `A ficha diz ${range[1]} a ${range[2]} séries: usamos ${range[2]}.` : Number.isNaN(sets) && !timed ? SETS_UNKNOWN : null;
  return finish(Number.isNaN(sets) ? (timed ? 1 : reps.length > 1 ? reps.length : 3) : sets, reps, [], doubt);
}

/**
 * Tabela copiada de um PDF, sem separação entre as colunas: "Exercício Séries Repetições Carga" e
 * "Supino reto com barra 4 10 30 kg". Os valores são lidos da direita para a esquerda do nome; faltando
 * um, não dá para saber de qual coluna, e a linha fica marcada para conferir.
 */
function looseRow(columns: Column[], line: string): { cells: string[]; missing: boolean } | null {
  const at = columns.findIndex((c) => c.kind === "nome");
  if (at < 0 || line.includes("|")) return null;
  const before = columns.slice(0, at);
  const after = columns.slice(at + 1);
  const pattern: Partial<Record<Column["kind"], string>> = {
    series: String.raw`\d{1,2}(?:\s*x)?`,
    reps: `(?:${REPS})(?:\\s*${REP_WORD})?`,
    volume: String.raw`\d{1,2}\s*x\s*(?:${REPS})`,
    carga: String.raw`-|(?:${NUM}(?:\s*[/-]\s*${NUM})*)\s*${KG}?|livre|corporal|peso do corpo|barra`,
    descanso: `-|${DURATION}`,
    tempo: `-|${DURATION}`,
    obs: ".*",
  };
  const tail = after.map((c) => pattern[c.kind] ?? String.raw`\S+`);
  for (let used = tail.length; used >= 1; used--) {
    const lead = before.map(() => String.raw`(\S+)\s+`).join("");
    const m = line.match(new RegExp(`^${lead}(\\D*?[a-zà-ú)º°.\\d]*?)\\s+${tail.slice(0, used).map((p) => `(${p})`).join("\\s+")}$`, "i"));
    if (!m || !hasName(m[before.length + 1]!)) continue;
    // "Rosca 21 3 12 10": 21 é do nome, não o número de séries.
    const sets = after.findIndex((c) => c.kind === "series");
    if (sets >= 0 && sets < used && Number.parseInt(m[before.length + 2 + sets]!, 10) > 8) continue;
    return { cells: [...m.slice(1), ...tail.slice(used).map(() => "")].map((c) => (c ?? "").trim()), missing: used < tail.length && after.slice(used).some((c) => c.kind !== "obs") };
  }
  return null;
}

/* ------------------------------ Ficha inteira ------------------------------ */

/** Linha do texto já limpa, com a posição dela no texto original. */
type SourceLine = { text: string; at: number[] };

/** "Segunda: supino reto 4x10, crucifixo 3x12": o título e os exercícios em linhas separadas. */
function splitHeading(line: SourceLine): SourceLine[] {
  const m = line.text.match(/^([^:|]{1,40}?)\s*(?::|\s-)\s+(?=[a-zà-ú])(.+)$/i);
  return m && headingOf(m[1]!) && volumeIn(m[2]!) ? [{ ...line, text: m[1]! }, { ...line, text: m[2]! }] : [line];
}

/** Rótulo numa linha e valor na seguinte, como ao copiar a tela de um app: "Séries" / "4" vira "Séries: 4". */
function joinLabels(lines: SourceLine[]): SourceLine[] {
  const out: SourceLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const above = out.at(-1);
    if (above && isUnitOf(above.text, lines[i]!.text)) {
      out[out.length - 1] = { text: `${above.text} ${lines[i]!.text}`, at: [...above.at, ...lines[i]!.at] };
      continue;
    }
    const kind = lines[i]!.text.includes("|") ? null : columnKind(lines[i]!.text);
    const next = lines[i + 1];
    if (kind && ["series", "reps", "carga", "descanso", "tempo"].includes(kind) && next && /^(?:\d|-$|falha|m[aá]x)/i.test(next.text) && next.text.length <= 24) {
      const label = { series: "Séries", reps: "Repetições", carga: "Carga", descanso: "Descanso", tempo: "Tempo" }[kind as "series"];
      if (next.text !== "-") out.push({ text: `${label}: ${next.text}`, at: [...lines[i]!.at, ...next.at] });
      i++;
    } else out.push(lines[i]!);
  }
  return out;
}

/**
 * Sinais que algumas fontes gravam no PDF sem dizer que letra são ("4?10", "8?12"): descobre pelos
 * números em volta. O mesmo sinal é sempre a mesma letra no arquivo.
 */
function repairSigns(text: string): string {
  if (!/[\ue000-\uf8ff]/.test(text)) return text;
  const votes = new Map<string, number>();
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})\s?([\ue000-\uf8ff])\s?(?=(\d{1,2})(?!\d))/g)) {
    const [a, b] = [Number(m[1]), Number(m[3])];
    // 4 e 10 são séries e repetições; 8 e 12, uma faixa de repetições.
    const vote = a <= 6 && (b === a || b >= 2 * a) ? 1 : a >= 7 && b > a ? -1 : 0;
    votes.set(m[2]!, (votes.get(m[2]!) ?? 0) + vote);
  }
  return text
    .replace(/(\d\s?)([\ue000-\uf8ff])(?=\s?\d)/g, (_, before: string, sign: string) => `${before}${(votes.get(sign) ?? 0) > 0 ? "x" : "-"}`)
    .replace(/(?<=\S\s)[\ue000-\uf8ff](?=\s)/g, "-");
}

/** Lê o texto de uma ficha (uma ou várias, como Treino A, B e C). */
export function parseWorkoutText(raw: string): ParseResult {
  const text = repairSigns(raw);
  const source = joinLabels(
    text.split(/\r?\n/).flatMap((original, at) => {
      const line = clean(original);
      return line.replace(/[|\s]/g, "") ? [{ text: line, at: [at] }] : [];
    }),
  ).flatMap(splitHeading);
  const lines = source.map((l) => l.text);
  const sheets: Array<ParsedSheet & { key: string | null; rest: number | null; shared: SharedVolume | null }> = [];
  const unrecognized: LooseLine[] = [];
  let current: (typeof sheets)[number] | null = null;
  let table: Column[] | null = null;
  /** Nome no alto de um cartão ("Supino reto" e, embaixo, a linha de títulos e a de valores). */
  let card: string | null = null;
  let generalRest: number | null = null;
  /** Exercícios que receberam o descanso de uma linha solta logo abaixo deles. */
  const alone = new Set<ParsedExercise>();
  // Sem "Treino A" nem dias da semana, os grupos musculares podem ser os títulos dos treinos.
  const titled = lines.some((l) => headingOf(l.split("|")[0]!) !== null || !!sharedVolume(l)?.heading);

  const open = (h: Heading) => {
    const same = sheets.find((s) => h.key !== null && s.key === h.key);
    // O mesmo título de novo (na página seguinte, ou depois de um resumo dos dias): continua a ficha.
    if (same && (same === current || same.exercises.length === 0)) {
      same.focus ||= h.focus;
      if (same.weekdays.length === 0) same.weekdays = h.weekdays;
      current = same;
      return;
    }
    current = { key: h.key, name: h.name, focus: h.focus, weekdays: h.weekdays, exercises: [], rest: null, shared: null };
    sheets.push(current);
  };
  const ensure = () => {
    if (!current) {
      current = { key: null, name: "", focus: "", weekdays: [], exercises: [], rest: null, shared: null };
      sheets.push(current);
    }
    return current;
  };
  const lastExercise = () => current?.exercises[current.exercises.length - 1] ?? null;

  /** Lê a linha `i` (e as seguintes que forem do mesmo exercício). Devolve a última linha usada. */
  const step = (start: number): number => {
    let i = start;
    const line = lines[i]!;
    const cells = line.split("|").map((c) => c.trim());

    const header = readHeader(cells.length > 1 ? cells : (splitTitles(line)?.map((t) => t.title) ?? cells));
    if (header) {
      const name = header.find((c) => c.kind === "nome");
      const title = name && columnKind(name.title) === null ? headingOf(name.title) : null;
      if (title) open(title);
      table = header;
      card = name ? null : (unrecognized.at(-1)?.text === lines[i - 1] && lines[i - 1] !== undefined && looksLikeName(lines[i - 1]!) ? unrecognized.pop()!.text : null);
      return i;
    }
    const loose = table && cells.length === 1 ? looseRow(table, line) : null;
    if (table && (cells.length > 1 || loose)) {
      const row = fromRow(table, loose?.cells ?? cells, card, line);
      if (row && "exercise" in row && loose?.missing) row.exercise.doubt ??= "Falta um valor nesta linha: confira a carga e o descanso.";
      if (row && "exercise" in row) {
        const group = cells[table.findIndex((c) => c.kind === "ficha" || c.kind === "dia")];
        const owner = group ? (headingOf(/^[a-h1-9]$/i.test(group) ? `Treino ${group.toUpperCase()}` : group) ?? null) : null;
        const now = current as (typeof sheets)[number] | null;
        const same = owner && now && (owner.key !== null ? owner.key === now.key : now.key === null && String(owner.weekdays) === String(now.weekdays) && owner.focus === now.focus);
        if (owner && !same) open(owner);
        ensure().exercises.push(row.exercise);
        card = null;
        return i;
      }
      if (row && "nextSet" in row) {
        const last = lastExercise();
        if (last && last.scheme.length < MAX_SETS) {
          last.scheme.push(row.nextSet);
          last.lines.push(...source[i]!.at);
          return i;
        }
      }
    }

    const shared = sharedVolume(line);
    if (shared) {
      if (shared.heading) open(shared.heading);
      ensure().shared = shared.volume;
      return i;
    }

    const heading = headingOf(line);
    // "A) Supino" seguido dos números é exercício; "A) Peito" é a ficha A.
    if (heading && !(LETTERED.test(line) && lines[i + 1] && infoOnly(lines[i + 1]!) && !isGroup(heading.focus))) {
      const sheet = current as (typeof sheets)[number] | null;
      if (heading.key === null && heading.name === "" && sheet && sheet.exercises.length === 0 && sheet.weekdays.length === 0 && heading.weekdays.length > 0) {
        // Dias logo depois do título: "Treino A" / "Segunda e quinta".
        sheet.weekdays = heading.weekdays;
        sheet.focus ||= heading.focus;
      } else open(heading);
      return i;
    }

    const noted = lastExercise();
    if (noted && /^(?:obs|observa[cç][aã]o|nota|dica)\b/i.test(line)) {
      noted.notes = `${noted.notes ? `${noted.notes} · ` : ""}${line.replace(/^(?:obs(?:erva[cç][aã]o)?|nota|dica)\s*[:.]*\s*/i, "")}`.slice(0, 500);
      return i;
    }

    const many = withMethod(line, (rest) => {
      const list = splitMany(rest)?.map(asExercise);
      return list && list.every((e) => e !== null) ? list : null;
    });
    if (many) {
      ensure().exercises.push(...many);
      return i;
    }

    // Nome numa linha e números nas seguintes (cartões de aplicativo, foto, lista com sublinha).
    if (looksLikeName(line) && !volumeIn(line) && lines[i + 1] && infoOnly(lines[i + 1]!)) {
      let n = i + 1;
      while (n + 1 < lines.length && n - i < 5 && infoOnly(lines[n + 1]!) && !volumeIn(lines[n]!.includes("x") ? lines[n + 1]! : "")) n++;
      const joined = asExercise([line, ...lines.slice(i + 1, n + 1)].join(" | "));
      if (joined) {
        ensure().exercises.push(joined);
        if (n > i + 1 && restIn(lines[n]!)?.from === 0) alone.add(joined);
        i = n;
        return i;
      }
    }

    // "Descanso de 60 s entre as séries. Bom treino!", solto: vale para os exercícios que não dizem o seu.
    const phrase = line.split(/(?<=[a-zà-ú\d)])[.!]\s+/).find((p) => {
      const r = restIn(p);
      return r !== null && !hasName(`${p.slice(0, r.from)} ${p.slice(r.to)}`.replace(/\b(?:entre|todas?|todos|as|os|s[ée]ries|exerc[ií]cios|cada|de|para|geral)\b/gi, ""));
    });
    if (phrase) {
      const seconds = restIn(phrase)!.seconds;
      const last = lastExercise();
      if (last && last.restSeconds === null && !/entre|tod[oa]s|geral/i.test(phrase) && !lines[i - 1]?.includes("|")) {
        last.restSeconds = seconds;
        alone.add(last);
      }
      else if (current) (current as (typeof sheets)[number]).rest = seconds;
      else generalRest = seconds;
      if (phrase.length >= line.length - 2) return i;
      unrecognized.push({ text: line.replace(phrase, "").replace(/^[\s.!]+/, ""), line: source[i]!.at[0]! });
      return i;
    }

    const volume = (current as (typeof sheets)[number] | null)?.shared ?? null;
    const [exercise] = isNoise(line)
      ? []
      : (withMethod(line, (rest) => {
          const e = asExercise(rest);
          if (e) return [volume && e.doubt === SETS_UNKNOWN ? { ...e, scheme: schemeFrom(volume.sets, e.scheme.map((s) => s.reps), e.scheme.map((s) => s.loadKg)), doubt: null } : e];
          // Só o nome, numa ficha que já disse as séries de todos: "Treino A - 3x12" / "Supino reto".
          if (!volume?.reps || !looksLikeName(rest) || !knownMovement(rest) || isGroup(rest)) return null;
          return [{ name: tidyName(rest), scheme: schemeFrom(volume.sets, volume.reps, loadsIn(rest)?.loads ?? []), restSeconds: null, notes: "", source: line.slice(0, 300), doubt: null, lines: [] }];
        }) ?? []);
    if (exercise) {
      ensure().exercises.push(exercise);
      return i;
    }

    if (isGroup(line)) {
      const sheet = current as (typeof sheets)[number] | null;
      // Depois do título é o foco; no meio da ficha, só separa os grupos.
      if (!titled) open({ key: null, name: "", focus: tidyFocus(line), weekdays: [] });
      else if (sheet && sheet.exercises.length === 0) sheet.focus ||= tidyFocus(line);
      return i;
    }
    if (!isNoise(line)) unrecognized.push({ text: line.replace(/(?:\s*\|\s*)+/g, " | ").replace(/^ \| | \| $/g, ""), line: source[i]!.at[0]! });
    return i;
  };

  for (let i = 0; i < lines.length; i++) {
    const from = i;
    i = step(from);
    // Os exercícios que acabaram de sair daqui: de que linhas do texto eles são.
    const list = (current as (typeof sheets)[number] | null)?.exercises ?? [];
    for (let k = list.length - 1; k >= 0 && list[k]!.lines.length === 0; k--) list[k]!.lines = source.slice(from, i + 1).flatMap((l) => l.at);
  }

  // Sem letra, ou com a letra repetida: Treino A, B, C... na ordem da ficha.
  let filled = sheets.filter((s) => s.exercises.length > 0);
  if (!titled && filled.length > 1 && filled.some((s) => s.exercises.length < 4)) {
    // Grupos com poucos exercícios são partes do mesmo treino ("PEITO", "TRÍCEPS"), não treinos separados.
    filled = [{ ...filled[0]!, focus: filled.map((s) => s.focus).filter(Boolean).join(", ").slice(0, 160), exercises: filled.flatMap((s) => s.exercises) }];
  }
  // "Descanso 90s" no fim da ficha, sem nenhum outro descanso nela: é o de todos os exercícios, não só do último.
  for (const s of filled) {
    const rested = s.exercises.filter((e) => e.restSeconds !== null);
    if (rested.length === 1 && s.exercises.length > 1 && rested[0] === s.exercises.at(-1) && alone.has(rested[0]!)) s.rest ??= rested[0]!.restSeconds;
  }
  // Um descanso só, escrito no fim da ficha, e nenhum exercício com o seu: vale para todos os treinos.
  if (generalRest === null && !filled.some((s) => s.exercises.some((e) => e.restSeconds !== null))) {
    const declared = [...new Set(sheets.flatMap((s) => (s.rest === null ? [] : [s.rest])))];
    if (declared.length === 1) generalRest = declared[0]!;
  }
  const used = new Set(filled.map((s) => s.name).filter((n, i, all) => n && all.indexOf(n) === i));
  const seen = new Set<string>();
  const result = filled.map((s, i): ParsedSheet => {
    let name = s.name;
    if (!name || seen.has(name)) {
      let k = i;
      while (used.has(`Treino ${String.fromCharCode(65 + k)}`) && k < 25) k++;
      name = `Treino ${String.fromCharCode(65 + k)}`;
      used.add(name);
    }
    seen.add(name);
    return { name, focus: s.focus, weekdays: s.weekdays, exercises: s.exercises.map((e) => ({ ...e, restSeconds: e.restSeconds ?? s.rest ?? generalRest })) };
  });
  return { sheets: result, unrecognized: unrecognized.slice(0, 50) };
}
