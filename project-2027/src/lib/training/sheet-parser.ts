import { cleanLoad, cleanReps, MAX_SETS, type SetSchemeEntry } from "./set-scheme";

/**
 * Leitura de fichas de treino em texto (colado de outro app, extraído de PDF ou reconhecido numa
 * foto), sem IA: cabeçalhos ("Treino A — Peito", dias da semana), exercícios com "4x10",
 * "3 séries de 12", repetições e cargas por série ("12/10/8", "20/25/30 kg"), descanso ("1'30",
 * "90s") e observações. O resultado é sempre revisado pela pessoa antes de salvar.
 */

export type ParsedExercise = {
  name: string;
  scheme: SetSchemeEntry[];
  restSeconds: number | null;
  notes: string;
  /** Linha original, para a revisão. */
  source: string;
  /** Faltou alguma informação (ex.: número de séries) e foi usado um padrão. */
  guessed: boolean;
};

export type ParsedSheet = { name: string; focus: string; weekdays: number[]; exercises: ParsedExercise[] };
export type ParseResult = { sheets: ParsedSheet[]; unrecognized: string[] };

const WEEKDAYS: Array<[RegExp, number]> = [
  [/\bdom(ingo)?\b/, 0],
  [/\bseg(unda)?(-feira)?\b/, 1],
  [/\bter(ca|ça)?(-feira)?\b/, 2],
  [/\bqua(rta)?(-feira)?\b/, 3],
  [/\bqui(nta)?(-feira)?\b/, 4],
  [/\bsex(ta)?(-feira)?\b/, 5],
  [/\bsab(ado)?\b|\bsáb(ado)?\b/, 6],
];

const strip = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Linha limpa: sem marcadores de lista, com "×" virando "x" e espaços simples. */
function clean(line: string): string {
  return line
    .replace(/[×✕✖]/g, "x")
    .replace(/[–—]/g, "-")
    .replace(/\t+/g, " | ")
    .replace(/\s+/g, " ")
    .replace(/^\s*(?:[-•*▪●◦·>]+|\(?\d{1,2}\s*[.)ºª°-]|\d{1,2}\s*[-:]\s)\s*/, "")
    .trim();
}

function weekdaysIn(text: string): number[] {
  const t = strip(text);
  const out = new Set<number>();
  for (const [re, d] of WEEKDAYS) if (re.test(t)) out.add(d);
  return [...out].sort((a, b) => a - b);
}

/** Cabeçalho de ficha: "Treino A", "FICHA B - Costas", "A) Pernas", "Dia 2: Superiores". */
const HEADER = /^(?:(?:treino|ficha|rotina|dia|divis[aã]o)\s*([a-z]|[1-9])\b|([a-h])\s*[)\-:.]\s+\S)/i;

function asHeader(line: string): { name: string; focus: string; weekdays: number[] } | null {
  if (/\d\s*x\s*\d|\d\s*s[ée]ries?/i.test(line)) return null; // tem séries: é exercício
  const m = line.match(HEADER);
  if (!m) return null;
  const letter = (m[1] ?? m[2] ?? "").toUpperCase();
  const prefix = /^(ficha)/i.test(line) ? "Ficha" : /^dia/i.test(line) ? "Dia" : "Treino";
  const name = `${prefix} ${letter}`;
  const rest = line
    .replace(HEADER, "")
    .replace(/^[\s\-:–|).]+/, "")
    .replace(/\(?\b(seg|ter|qua|qui|sex|s[áa]b|dom)[^)]*\)?/gi, (x) => (weekdaysIn(x).length ? "" : x))
    .trim();
  const focusSource = m[2] ? line.replace(/^[a-h]\s*[)\-:.]\s*/i, "") : rest;
  return { name, focus: focusSource.replace(/\s*[-|]\s*$/, "").slice(0, 160), weekdays: weekdaysIn(line) };
}

/** Descanso em segundos: "desc 60s", "descanso: 1min", "intervalo 1'30", "pausa 1:30", "90s de descanso". */
function restIn(text: string): { seconds: number; match: string } | null {
  const m = text.match(/(?:desc(?:anso)?|intervalo|pausa|rest)\s*[:.]?\s*(\d{1,3})(?:\s*(min(?:utos?)?|m\b|')\s*(\d{1,2})?\s*(?:s|seg|")?|\s*:\s*(\d{2})|\s*(s|seg|segundos|")(?![a-z]))?/i);
  if (m) {
    const n = Number(m[1]);
    let seconds = n;
    if (m[4]) seconds = n * 60 + Number(m[4]);
    else if (m[2]) seconds = n * 60 + Number(m[3] ?? 0);
    else if (!m[5] && n <= 5) seconds = n * 60; // "descanso 2": minutos
    return { seconds: Math.min(600, seconds), match: m[0] };
  }
  const after = text.match(/(\d{1,3})\s*(s|seg|segundos|"|min|')\s*(?:de\s*)?(?:desc(?:anso)?|intervalo)/i);
  if (after) {
    const n = Number(after[1]);
    return { seconds: Math.min(600, /min|'/.test(after[2]!) ? n * 60 : n), match: after[0] };
  }
  return null;
}

/** Cargas: "20kg", "20 kg cada", "carga 100/120/140", "20/25/30 kg", "kg: 20-22,5-25". */
function loadsIn(text: string): { loads: number[]; match: string } | null {
  const list = text.match(/(?:carga|peso|kg)\s*[:=]?\s*((?:\d{1,3}(?:[.,]\d{1,2})?\s*(?:kg)?\s*[/\-;]\s*)+\d{1,3}(?:[.,]\d{1,2})?)\s*(?:kg)?/i) ?? text.match(/((?:\d{1,3}(?:[.,]\d{1,2})?\s*[/;]\s*)+\d{1,3}(?:[.,]\d{1,2})?)\s*kg/i);
  if (list) {
    const loads = list[1]!.split(/[/\-;]/).map((v) => cleanLoad(v.replace(/kg/i, "")));
    if (loads.every((l) => l !== null)) return { loads: loads as number[], match: list[0] };
  }
  const single = text.match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*kg\b/i) ?? text.match(/(?:carga|peso)\s*[:=]?\s*(\d{1,3}(?:[.,]\d{1,2})?)/i);
  if (single) {
    const l = cleanLoad(single[1]);
    if (l !== null) return { loads: [l], match: single[0] };
  }
  return null;
}

/** Séries e repetições: "4x10", "4 x 10-12", "3x12/10/8", "3x30s", "4 séries de 10", "3x falha". */
function volumeIn(text: string): { sets: number | null; reps: string[]; match: string } | null {
  // Uma faixa pode vir com a unidade de tempo no fim ("20-30s", "20 a 30 min"): a unidade fica junto.
  const repsToken = String.raw`(\d{1,3}\s*(?:-|a|até)\s*\d{1,3}(?:\s*(?:s|seg|segundos|min|')(?![a-z]))?|\d{1,3}(?:\s*\/\s*\d{1,3})+|\d{1,3}\s*(?:s|seg|segundos|min|')(?![a-z])|\d{1,3}|falha|m[aá]x(?:imo)?)`;
  const x = text.match(new RegExp(String.raw`\b(\d{1,2})\s*x\s*` + repsToken, "i"));
  if (x) {
    const sets = Number(x[1]);
    const reps = x[2]!.includes("/") ? x[2]!.split("/").map((r) => cleanReps(r)) : [cleanReps(x[2]!)];
    return { sets, reps, match: x[0] };
  }
  const series = text.match(new RegExp(String.raw`\b(\d{1,2})\s*s[ée]ries?\s*(?:de|com|x)?\s*` + repsToken + String.raw`\s*(?:repeti[cç][oõ]es|reps?)?`, "i"));
  if (series) {
    const reps = series[2]!.includes("/") ? series[2]!.split("/").map((r) => cleanReps(r)) : [cleanReps(series[2]!)];
    return { sets: Number(series[1]), reps, match: series[0] };
  }
  const repsOnly = text.match(/\b(\d{1,3}(?:\s*\/\s*\d{1,3})+|\d{1,3}\s*(?:-|a)\s*\d{1,3}|\d{1,3})\s*(?:repeti[cç][oõ]es|reps?)\b/i);
  if (repsOnly) {
    const reps = repsOnly[1]!.includes("/") ? repsOnly[1]!.split("/").map((r) => cleanReps(r)) : [cleanReps(repsOnly[1]!)];
    return { sets: reps.length > 1 ? reps.length : null, reps, match: repsOnly[0] };
  }
  const timeOnly = text.match(/\b(\d{1,3})\s*(min|minutos)\b/i);
  if (timeOnly && !/desc|intervalo|pausa/i.test(text.slice(Math.max(0, (timeOnly.index ?? 0) - 12), timeOnly.index))) {
    return { sets: 1, reps: [`${timeOnly[1]}min`], match: timeOnly[0] };
  }
  return null;
}

/** Linha de tabela: "Supino reto | 4 | 10 | 20 | 60" (nome, séries, repetições, carga, descanso). */
function tableRow(line: string): ParsedExercise | null {
  const cells = line.split(/\s*\|\s*/).filter(Boolean);
  if (cells.length < 3 || !/[a-zà-ú]/i.test(cells[0]!) || !/^\d{1,2}$/.test(cells[1]!)) return null;
  const sets = Math.min(MAX_SETS, Number(cells[1]));
  const reps = (cells[2] ?? "").includes("/") ? cells[2]!.split("/").map(cleanReps) : [cleanReps(cells[2] ?? "")];
  const loadsRaw = (cells[3] ?? "").split(/[/\-;]/).map((v) => cleanLoad(v));
  const rest = cells[4] ? restIn(`desc ${cells[4]}`) : null;
  const scheme = Array.from({ length: sets || reps.length || 1 }, (_, i) => ({ reps: reps[i] ?? reps[reps.length - 1] ?? "10", loadKg: loadsRaw[i] ?? loadsRaw[loadsRaw.length - 1] ?? null }));
  return { name: tidyName(cells[0]!), scheme, restSeconds: rest?.seconds ?? null, notes: cells.slice(5).join(" · ").slice(0, 500), source: line, guessed: false };
}

function tidyName(raw: string): string {
  const name = raw
    .replace(/\b(obs|observa[cç][aã]o)\b.*$/i, "")
    .replace(/[\s\-:|·,;]+$/g, "")
    .replace(/^[\s\-:|·,;]+/g, "")
    .trim();
  return name.charAt(0).toUpperCase() + name.slice(1, 80);
}

/** Uma linha de exercício (null quando a linha não tem séries/repetições reconhecíveis). */
function asExercise(line: string): ParsedExercise | null {
  const row = tableRow(line);
  if (row) return row;
  const volume = volumeIn(line);
  if (!volume) return null;
  const at = line.toLowerCase().indexOf(volume.match.toLowerCase());
  const name = tidyName(line.slice(0, at > 0 ? at : 0));
  if (name.length < 3 || !/[a-zà-ú]{3}/i.test(name)) return null;
  let rest = line.slice(at + volume.match.length);
  const loads = loadsIn(rest) ?? loadsIn(line.slice(0, at));
  if (loads) rest = rest.replace(loads.match, " ");
  const restInfo = restIn(rest);
  if (restInfo) rest = rest.replace(restInfo.match, " ");
  const notes = rest
    .replace(/\b(obs(erva[cç][aã]o)?)\s*[:.]?/i, "")
    .replace(/^[\s\-:|·,;()]+|[\s\-:|·,;()]+$/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const guessed = volume.sets === null;
  const count = Math.min(MAX_SETS, volume.sets ?? (volume.reps.length > 1 ? volume.reps.length : 3));
  const scheme = Array.from({ length: count }, (_, i) => ({
    reps: volume.reps[i] ?? volume.reps[volume.reps.length - 1] ?? "10",
    loadKg: loads ? (loads.loads[i] ?? loads.loads[loads.loads.length - 1] ?? null) : null,
  }));
  return { name, scheme, restSeconds: restInfo?.seconds ?? null, notes: notes.slice(0, 500), source: line, guessed };
}

/** Lê o texto de uma ficha (uma ou várias, como Treino A, B e C). */
export function parseWorkoutText(text: string): ParseResult {
  const lines = text
    .split(/\r?\n/)
    .map(clean)
    .filter((l) => l.length > 0);
  const sheets: ParsedSheet[] = [];
  const unrecognized: string[] = [];
  let current: ParsedSheet | null = null;
  const ensure = () => {
    if (!current) {
      current = { name: "Treino A", focus: "", weekdays: [], exercises: [] };
      sheets.push(current);
    }
    return current;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const header = asHeader(line);
    if (header) {
      current = { name: header.name, focus: header.focus, weekdays: header.weekdays, exercises: [] };
      sheets.push(current);
      continue;
    }
    let exercise = asExercise(line);
    // OCR costuma separar o nome (uma linha) dos números (a linha seguinte).
    if (!exercise && !/\d/.test(line) && i + 1 < lines.length && volumeIn(lines[i + 1]!) && !asExercise(lines[i + 1]!)) {
      exercise = asExercise(`${line} ${lines[i + 1]}`);
      if (exercise) i++;
    }
    if (exercise) {
      ensure().exercises.push(exercise);
      continue;
    }
    const sheet = current as ParsedSheet | null;
    const lastExercise = sheet?.exercises[sheet.exercises.length - 1];
    if (lastExercise && /^(obs|observa[cç][aã]o|nota|dica)\b/i.test(line)) {
      lastExercise.notes = `${lastExercise.notes ? `${lastExercise.notes} · ` : ""}${line.replace(/^(obs(erva[cç][aã]o)?|nota|dica)\s*[:.]?\s*/i, "")}`.slice(0, 500);
      continue;
    }
    const days = weekdaysIn(line);
    if (sheet && days.length > 0 && line.length < 60 && sheet.exercises.length === 0) {
      sheet.weekdays = days;
      continue;
    }
    unrecognized.push(line);
  }
  // Letras repetidas ou ausentes: renomeia em sequência (Treino A, B, C...).
  const names = new Set<string>();
  sheets.forEach((s, i) => {
    if (names.has(s.name)) s.name = `Treino ${String.fromCharCode(65 + i)}`;
    names.add(s.name);
  });
  return { sheets: sheets.filter((s) => s.exercises.length > 0), unrecognized: unrecognized.slice(0, 50) };
}
