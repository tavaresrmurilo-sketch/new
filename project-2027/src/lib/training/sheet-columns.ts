/**
 * Colunas das fichas em tabela (planilha, Word, PDF de aplicativo ou foto): o que cada uma informa,
 * pelo título. Usado para montar as linhas de um PDF e para ler o texto de uma tabela.
 */
export type ColumnKind =
  | "nome"
  | "series"
  | "reps"
  | "volume" // séries e repetições juntas: "4x10"
  | "serie" // uma coluna por série: "1ª série"
  | "carga"
  | "descanso"
  | "tempo"
  | "obs"
  | "semana" // colunas para anotar a carga de cada semana
  | "ficha"
  | "dia"
  | "fora"; // número do exercício, grupo muscular, imagem, conferência...

export type Column = { kind: ColumnKind; title: string; unit: "s" | "min" | null };

/** Texto sem acentos, em minúsculas. */
export const strip = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const REP = "(?:repeticoes|repeticao|repet|reps?|r)";
const TITLES: Array<[RegExp, ColumnKind]> = [
  [new RegExp(`^(?:series?|ser|sets?|s)(?: ?[x/-] ?| (?:e|por) )${REP}$|^(?:volume|prescricao|sxr)$`), "volume"],
  [/^(?:(?:n|numero|qtde?|quantidade) )?(?:de )?(?:series?|sets?|ser|sr|ss?)$/, "series"],
  [new RegExp(`^(?:(?:n|numero|qtde?|quantidade) )?(?:de )?${REP}(?: ?(?:/|ou|x) ?(?:tempo|duracao|min|seg|s))?$`), "reps"],
  [/^(?:\d (?:serie|set|s)|(?:serie|set|s) ?\d)$/, "serie"],
  [/^(?:sem(?:ana)?s? ?\d+|\d+ ?sem(?:ana)?|(?:carga|peso|kg) \d+|data|datas)$/, "semana"],
  [/^(?:cargas?|pesos?|kgs?|quilos|load)(?: (?:em )?(?:kgs?|atual|inicial|sugerida|planejada|quilos))*$/, "carga"],
  [/^(?:tempo de )?(?:descanso|desc|intervalos?|interv|int|pausa|recuperacao|recup|rec|rest)(?: (?:entre )?(?:as )?series?)?(?: ?(?:em )?(?:s|seg|segs|segundos|min|minutos))?$/, "descanso"],
  [/^(?:exercicios?|exerc|exs?|movimentos?|atividades?|nomes?(?: do exercicio)?|descricao)$/, "nome"],
  [/^(?:tempo|duracao|minutos|min|segundos|seg)(?: (?:min|seg|s))?$/, "tempo"],
  [/^(?:obs|observac(?:ao|oes)|anotac(?:ao|oes)|notas?|dicas?|execucao|orientac(?:ao|oes)|detalhes?|tecnicas?|metodos?|comentarios?|instruc(?:ao|oes)|variac(?:ao|oes))$/, "obs"],
  [/^(?:treino|ficha|divisao)$/, "ficha"],
  [/^dias?(?: da semana)?$/, "dia"],
  [/^(?:n|no|ord|ordem|item|seq|cod|codigo|grupos?(?: muscular(?:es)?)?|grupamento(?: muscular)?|musculos?|musculatura|regiao|imagem|foto|video|ok|feito|check|x|link|status)$/, "fora"],
];

const tidy = (title: string) =>
  strip(title)
    .replace(/[ºª°#.:()[\]*•]|^\s*[-–—+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Unidade que quebrou para a linha de baixo do número: "descanso 60" / "seg" (que também abrevia segunda-feira). */
export const isUnitOf = (before: string, text: string) => /^(?:kgs?|s|segs?|segundos?|min|minutos?)\.?$/i.test(text.trim()) && /\d$/.test(before.trim());

/** Títulos comuns, para reconhecer os que a leitura de uma imagem trocou por uma letra ("Repetiçõe", "Descanco"). */
const COMMON: Array<[string, ColumnKind]> = [
  ["exercicio", "nome"],
  ["exercicios", "nome"],
  ["series", "series"],
  ["repeticoes", "reps"],
  ["repeticao", "reps"],
  ["descanso", "descanso"],
  ["intervalo", "descanso"],
  ["observacoes", "obs"],
  ["observacao", "obs"],
  ["carga", "carga"],
  ["cargas", "carga"],
];

/** Uma letra trocada, faltando ou sobrando. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, from: number) => x.slice(from);
  return rest(a, i + 1) === rest(b, i + 1) || rest(a, i + 1) === rest(b, i) || rest(a, i) === rest(b, i + 1);
}

/** O que a coluna informa, ou null quando o título não é de uma coluna conhecida. */
export function columnKind(title: string): ColumnKind | null {
  // "(kg)" sai como "(ko)" ou "(k9)" numa foto.
  const t = tidy(title.replace(/^\s*#\s*$/, "n").replace(/\(\s*k[o0q9]\s*\)?$/i, "(kg)").replace(/[\ue000-\uf8ff]/g, " ").trim());
  if (!t) return null;
  const exact = TITLES.find(([re]) => re.test(t))?.[1];
  if (exact || t.length < 5) return exact ?? null;
  return COMMON.find(([name]) => nearly(t, name))?.[1] ?? null;
}

/** Parece um valor da ficha (número, "4x10", "30 kg", "1'30"), e não um título de coluna. */
const isValue = (cell: string) => /^\W*\d/.test(cell) && columnKind(cell) === null;

const VOLUME: ReadonlySet<ColumnKind> = new Set(["series", "reps", "volume", "serie", "tempo"]);

/**
 * Cabeçalho de tabela a partir das células da linha (null quando não é um). Precisa de uma coluna de
 * séries ou repetições e de pelo menos duas conhecidas. Muitas fichas põem "TREINO A" ou "PEITO" no
 * lugar de "Exercício": a primeira coluna sem título conhecido vira a dos nomes.
 */
export function readHeader(cells: string[]): Column[] | null {
  if (cells.length < 2 || cells.some(isValue)) return null;
  const columns: Column[] = cells.map((title) => {
    const t = tidy(title);
    return { kind: columnKind(title) ?? "obs", title: title.trim(), unit: /\b(?:min|minutos)$/.test(t) ? "min" : /\b(?:s|seg|segs|segundos)$/.test(t) && t !== "s" ? "s" : null };
  });
  const known = columns.filter((c) => columnKind(c.title) !== null);
  const weeks = known.filter((c) => c.kind === "semana").length >= 2 && known.some((c) => c.kind === "nome");
  // "kg | seg" são as unidades que quebraram para baixo dos valores, não os títulos.
  if (known.length < 3 && known.every((c) => /^(?:kgs?|s|segs?|min|x)$/.test(tidy(c.title)))) return null;
  if (known.length < 2 || known.length * 2 < columns.length || !(weeks || known.some((c) => VOLUME.has(c.kind)))) return null;
  if (!columns.some((c) => c.kind === "nome")) {
    const first = columns.findIndex((c) => VOLUME.has(c.kind));
    // Título livre ("TREINO A") ou vazio antes da primeira coluna de números; "Treino" sozinho também serve.
    const name = columns.slice(0, first).findLastIndex((c) => columnKind(c.title) === null || c.kind === "ficha");
    if (name >= 0) columns[name] = { ...columns[name]!, kind: "nome" };
  }
  return columns;
}

/**
 * Títulos colados numa linha só, sem separação ("Exercício Séries Repetições Carga"): devolve cada
 * título com a posição dele no texto, ou null quando a linha não é só de títulos.
 */
export function splitTitles(text: string): Array<{ title: string; from: number; to: number }> | null {
  const words = [...text.matchAll(/\S+/g)].map((m) => ({ text: m[0], from: m.index, to: m.index + m[0].length }));
  const out: Array<{ title: string; from: number; to: number }> = [];
  for (let i = 0; i < words.length; ) {
    let taken = 0;
    // O título mais longo primeiro: "Séries x Repetições", "Grupo muscular", "Carga (kg)".
    for (let n = Math.min(4, words.length - i); n > 0 && !taken; n--) {
      const title = text.slice(words[i]!.from, words[i + n - 1]!.to);
      if (columnKind(title) !== null) {
        out.push({ title, from: words[i]!.from, to: words[i + n - 1]!.to });
        taken = n;
      }
    }
    if (!taken) return null;
    i += taken;
  }
  return out.length > 0 ? out : null;
}
