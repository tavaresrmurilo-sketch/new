import { columnKind, isUnitOf, readHeader, splitTitles, type ColumnKind } from "./sheet-columns";
import { headingOf, looksLikeExercise } from "./sheet-parser";

/**
 * Monta as linhas de uma ficha a partir da posição de cada palavra na página (PDF ou foto lida no
 * aparelho): junta o que está na mesma linha, separa as colunas com " | ", reúne o nome que quebrou
 * em duas linhas dentro da célula e lê, um de cada vez, treinos que estão lado a lado.
 */

/**
 * Palavra ou trecho na página: `y` é a linha de base e cresce para baixo; `size` é a altura da letra.
 * `confidence` (0 a 100) é a certeza do leitor de imagem; o texto de um PDF não tem dúvida.
 */
export type Word = { text: string; x0: number; x1: number; y: number; size: number; confidence?: number };
export type PageWords = { width: number; height: number; words: Word[] };
/** Linha pronta para a leitura, com as palavras de que foi feita (é delas a certeza de cada valor) e a página. */
export type TextLine = { text: string; words: Word[]; page?: number };

type Cell = { text: string; x0: number; x1: number; words: Word[] };
type Line = { y: number; size: number; cells: Cell[] };
type GridColumn = { title: string; kind: ColumnKind; x0: number; x1: number };

const NUMERIC: ReadonlySet<ColumnKind> = new Set(["series", "reps", "volume", "serie", "carga", "descanso", "tempo", "semana"]);
const ANCHOR: ReadonlySet<ColumnKind> = new Set(["series", "reps", "volume", "serie", "tempo"]);
const middle = (c: { x0: number; x1: number }) => (c.x0 + c.x1) / 2;
const overlap = (a: { x0: number; x1: number }, b: { x0: number; x1: number }) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
const textOf = (line: Line) => line.cells.map((c) => c.text).join(" | ");
const lineOf = (line: Line, separator = " | "): TextLine => ({ text: line.cells.map((c) => c.text).join(separator), words: line.cells.flatMap((c) => c.words) });
const joined = (pieces: TextLine[], separator: string): TextLine => ({ text: pieces.map((p) => p.text).join(separator), words: pieces.flatMap((p) => p.words) });
const isValue = (text: string) => /\d|falha|m[aá]x/i.test(text);

/* ------------------------------ Linhas e células ------------------------------ */

/** Letra de largura fixa (bloco de notas, "máquina de escrever"): o espaço entre as palavras é o dobro do comum. */
function isFixedWidth(words: Word[]): boolean {
  const long = words.filter((w) => w.text.length >= 4 && !/\s/.test(w.text));
  const letter = (w: Word) => (w.x1 - w.x0) / (w.text.length - 0.2);
  // Palavras seguidas na mesma linha: em letra comum, a largura média de cada letra varia bastante de uma para a outra.
  const pairs = long.slice(1).flatMap((w, i) => (Math.abs(w.y - long[i]!.y) < 0.3 * w.size && w.x0 > long[i]!.x1 ? [{ change: Math.abs(letter(w) / letter(long[i]!) - 1), space: (w.x0 - long[i]!.x1) / w.size }] : []));
  return pairs.length >= 6 && pairs.filter((p) => p.change < 0.05 && p.space > 0.42).length >= 0.8 * pairs.length;
}

/** Linhas numeradas (1, 2, 3...) com o número encostado no nome: "1 Supino reto" é o "Supino reto". Muda `rows`. */
function dropRowNumbers(rows: Array<{ size: number; words: Word[] }>): void {
  const numbered = rows.filter(({ words: [first, second] }) => first && second && /^\d{1,2}$/.test(first.text.trim()) && /^\p{L}{3}/u.test(second.text.trim()));
  const numbers = numbered.map((r) => Number(r.words[0]!.text));
  // Cada treino pode recomeçar do 1; já "1, 1, 1" é a quantidade de séries, e fica.
  const next = numbers.filter((n, i) => i > 0 && n === numbers[i - 1]! + 1).length;
  const counting = numbers.length >= 3 && next >= numbers.length / 2 && numbers.every((n, i) => n === 1 || n === (numbers[i - 1] ?? 0) + 1);
  if (counting && numbered.every((r) => Math.abs(r.words[0]!.x0 - numbered[0]!.words[0]!.x0) < 1.5 * r.size)) for (const r of numbered) r.words.shift();
}

function linesOf(words: Word[], gap: number): Line[] {
  // Entre letras de largura fixa há uma folga maior: "22," e "5kg" podem ser "22,5kg".
  const fixed = isFixedWidth(words);
  const wide = fixed ? 1.8 * gap : gap;
  const tight = fixed ? 0.4 : 0.12;
  const rows: Array<{ y: number; size: number; words: Word[] }> = [];
  // Vizinha de parede na mesma altura: numa foto um pouco torta, "BARRA" e "W" não podem cair em linhas diferentes.
  const beside = (a: Word, b: Word) => Math.abs(a.y - b.y) <= 0.1 * a.size && Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1) < 0.6 * a.size;
  for (const w of words.filter((x) => x.text.trim() !== "").sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    const near = rows.slice(-3);
    const row = near.find((r) => r.words.some((o) => beside(o, w))) ?? near.find((r) => Math.abs(r.y - w.y) <= 0.4 * Math.max(r.size, w.size));
    if (row) {
      row.words.push(w);
      row.size = Math.max(row.size, w.size);
    } else rows.push({ y: w.y, size: w.size, words: [w] });
  }
  rows.sort((a, b) => a.y - b.y);
  for (const row of rows) row.words.sort((a, b) => a.x0 - b.x0);
  dropRowNumbers(rows);
  return rows
    .map((row) => {
      const cells: Cell[] = [];
      for (const w of row.words) {
        const last = cells[cells.length - 1];
        const space = last ? w.x0 - last.x1 : 0;
        // Marcador de lista ("•", "1.") faz parte do texto que vem depois, mesmo com um recuo grande.
        // E o rótulo ("Séries:") fica com o valor que vem depois.
        const marker = last && ((/^(?:[-•*▪●◦·>»✓\ue000-\uf8ff]|\(?\d{1,2}[.)])$/.test(last.text) && space < 4 * row.size) || (/(?:s[ée]ries?|repeti[cç][oõ]es|reps?|carga|peso|descanso|intervalo|tempo):$/i.test(last.text) && /^[\d-]/.test(w.text.trim()) && space < 2.5 * row.size));
        if (last && (space < wide * row.size || marker)) {
          last.text += `${space > tight * row.size || marker ? " " : ""}${w.text.trim()}`;
          last.x1 = Math.max(last.x1, w.x1);
          last.words.push(w);
        } else cells.push({ text: w.text.trim(), x0: w.x0, x1: w.x1, words: [w] });
      }
      return { y: row.y, size: row.size, cells };
    });
}

/** Cabeçalho e rodapé que se repetem nas páginas (nome da academia, "Página 1 de 3"): ficam só na primeira. */
function dropRepeated(pages: Array<{ height: number; lines: Line[] }>): void {
  if (pages.length < 2) return;
  const seen = new Map<string, number>();
  const edge = (page: { height: number }, line: Line) => line.y < page.height * 0.12 || line.y > page.height * 0.88;
  const key = (line: Line) => `${textOf(line).replace(/\d+/g, "#")}@${Math.round(line.y / 4)}`;
  for (const page of pages) for (const line of page.lines) if (edge(page, line)) seen.set(key(line), (seen.get(key(line)) ?? 0) + 1);
  const kept = new Set<string>();
  for (const page of pages) {
    page.lines = page.lines.filter((line) => {
      if (!edge(page, line) || (seen.get(key(line)) ?? 0) < 2 || readHeader(line.cells.map((c) => c.text))) return true;
      if (kept.has(key(line))) return false;
      kept.add(key(line));
      return true;
    });
  }
}

/* ------------------------------ Treinos lado a lado ------------------------------ */

/** Onde começa cada treino, quando a linha abre dois ou mais (dois títulos, ou dois "Exercício"). */
function sideBySide(line: Line): Cell[] | null {
  if (line.cells.length < 2) return null;
  const titles = line.cells.filter((c) => headingOf(c.text));
  if (titles.length >= 2 && titles.length === line.cells.length) return titles;
  const names = line.cells.filter((c) => columnKind(c.text) === "nome");
  return names.length >= 2 ? names : null;
}

/** Divisa entre dois blocos vizinhos: o maior espaço vazio entre eles nas linhas da região. */
function gutter(lines: Line[], from: number, to: number): number {
  const busy = lines
    .flatMap((l) => l.cells)
    .filter((c) => c.x1 > from && c.x0 < to && !(c.x0 < from && c.x1 > to))
    .map((c) => [Math.max(from, c.x0), Math.min(to, c.x1)] as const)
    .sort((a, b) => a[0] - b[0]);
  let best = { at: (from + to) / 2, width: 0 };
  let end = from;
  for (const [x0, x1] of [...busy, [to, to] as const]) {
    if (x0 - end > best.width) best = { at: (x0 + end) / 2, width: x0 - end };
    end = Math.max(end, x1);
  }
  return best.at;
}

function cut(lines: Line[], limits: number[]): Line[][] {
  const edges = [-Infinity, ...limits, Infinity];
  return edges.slice(1).map((to, i) =>
    lines.map((l) => ({ ...l, cells: l.cells.filter((c) => middle(c) >= edges[i]! && middle(c) < to) })).filter((l) => l.cells.length > 0),
  );
}

/** Página com texto corrido em duas colunas, sem títulos na mesma linha: há exercícios completos dos dois lados. */
function columnGutter(lines: Line[]): number | null {
  const wide = lines.filter((l) => l.cells.length >= 2).slice(0, 60);
  // Com um cabeçalho de tabela na página, os espaços vazios são as colunas dela.
  if (wide.length < 2 || lines.some((_, i) => gridAt(lines, i) !== null)) return null;
  const candidates = new Set(wide.flatMap((l) => l.cells.slice(1).map((c) => c.x0 - 1)));
  let best: { at: number; votes: number } | null = null;
  for (const at of candidates) {
    const crossed = wide.filter((l) => l.cells.some((c) => c.x0 < at - 1 && c.x1 > at + 1)).length;
    if (crossed > 0) continue;
    const votes = wide.filter((l) => {
      const side = (left: boolean) => l.cells.filter((c) => middle(c) < at === left).map((c) => c.text).join(" ");
      return looksLikeExercise(side(true)) && looksLikeExercise(side(false));
    }).length;
    if (votes >= 2 && votes > (best?.votes ?? 0)) best = { at, votes };
  }
  return best ? best.at : null;
}

/** Blocos da página na ordem de leitura: treinos lado a lado viram um depois do outro. */
function blocksOf(lines: Line[]): Line[][] {
  const at = lines.findIndex((l) => sideBySide(l) !== null);
  if (at < 0) {
    const x = columnGutter(lines);
    return x === null ? [lines] : cut(lines, [x]).flatMap(blocksOf);
  }
  const starts = sideBySide(lines[at]!)!;
  const titles = headingOf(starts[0]!.text) !== null;
  // A região vai até a próxima linha que abre treinos lado a lado do mesmo jeito (outra fileira de treinos).
  let end = lines.length;
  for (let i = at + 1; i < lines.length; i++) {
    const next = sideBySide(lines[i]!);
    if (next && (headingOf(next[0]!.text) !== null) === titles) {
      end = i;
      break;
    }
  }
  const region = lines.slice(at, end);
  const limits = starts.slice(1).map((c, i) => gutter(region, titles ? middle(starts[i]!) : starts[i]!.x1, titles ? middle(c) : c.x1));
  const blocks = cut(region, limits);
  return [...(at > 0 ? [lines.slice(0, at)] : []), ...blocks, ...(end < lines.length ? blocksOf(lines.slice(end)) : [])];
}

/* ------------------------------ Tabelas ------------------------------ */

/** Títulos de coluna colados num trecho só ("Séries Reps"): cada um na sua posição aproximada. */
function titleCells(line: Line): Cell[] {
  return line.cells.flatMap((c) => {
    if (columnKind(c.text) !== null) return [c];
    const parts = splitTitles(c.text);
    if (!parts || parts.length < 2) return [c];
    const unit = (c.x1 - c.x0) / Math.max(1, c.text.length);
    return parts.map((p) => ({ text: p.title, x0: c.x0 + p.from * unit, x1: c.x0 + p.to * unit, words: [] }));
  });
}

/** Cabeçalho de tabela na linha `i`, com os títulos que quebraram para a linha de cima ou de baixo. */
function gridAt(lines: Line[], i: number): { columns: GridColumn[]; from: number; to: number } | null {
  const line = lines[i]!;
  const cells = titleCells(line);
  if (cells.filter((c) => columnKind(c.text) !== null).length < 2 || cells.some((c) => /^\d/.test(c.text) && columnKind(c.text) === null)) return null;
  const merged = cells.map((c) => ({ ...c }));
  let from = i;
  let to = i;
  for (const dir of [-1, 1] as const) {
    for (let j = i + dir; j >= 0 && j < lines.length && j >= i - 2 && j <= i + 2; j += dir) {
      const other = lines[j]!;
      if (Math.abs(other.y - line.y) > 1.5 * line.size) break;
      // Só pedaços de título: curtos, sem números, cada um na direção de uma coluna já encontrada.
      if (other.cells.some((c) => /\d/.test(c.text) || c.text.length > 16 || headingOf(c.text)) || readHeader(other.cells.map((c) => c.text))) break;
      const pieces = other.cells.map((c) => {
        const target = merged.filter((m) => overlap(m, c) > 0).sort((a, b) => overlap(b, c) - overlap(a, c))[0] ?? null;
        return { c, target, text: !target ? c.text : dir < 0 ? `${c.text} ${target.text}` : `${target.text} ${c.text}` };
      });
      // Só junta se o título continuar fazendo sentido ("Séries x" + "Repetições", "Carga" + "(kg)").
      if (!pieces.every((p) => columnKind(p.text) !== null || p.target === null || columnKind(p.target.text) === null)) break;
      for (const { c, target, text } of pieces) {
        if (!target) merged.push({ ...c });
        else Object.assign(target, { text, x0: Math.min(target.x0, c.x0), x1: Math.max(target.x1, c.x1) });
      }
      if (dir < 0) from = j;
      else to = j;
    }
  }
  merged.sort((a, b) => a.x0 - b.x0);
  const header = readHeader(merged.map((c) => c.text));
  if (!header) return null;
  return { columns: merged.map((c, k) => ({ title: c.text, kind: header[k]!.kind, x0: c.x0, x1: c.x1 })), from, to };
}

/** Coluna de um trecho: a que mais coincide com ele ou, sem coincidir com nenhuma, a mais próxima. */
function columnOf(cell: { x0: number; x1: number }, columns: GridColumn[]): number {
  let best = 0;
  for (let k = 1; k < columns.length; k++) if (overlap(cell, columns[k]!) > overlap(cell, columns[best]!)) best = k;
  return best;
}

/** Células da linha nas colunas da tabela. Trecho que cobre duas colunas (números colados) é dividido por palavras. */
function placeCells(line: Line, columns: GridColumn[]): TextLine[] {
  const out: TextLine[] = columns.map(() => ({ text: "", words: [] }));
  let last = -1;
  const put = (k: number, raw: string, words: Word[]) => {
    // Zero sozinho numa coluna de números sai como a letra "o" na leitura de imagem.
    const text = NUMERIC.has(columns[k]!.kind) && /^[oO]$/.test(raw) ? "0" : raw;
    out[k] = { text: out[k]!.text ? `${out[k]!.text} ${text}` : text, words: [...out[k]!.words, ...words] };
    last = k;
  };
  for (const cell of line.cells) {
    const covers = columns.filter((c) => overlap(cell, c) > 0.5 * Math.min(c.x1 - c.x0, cell.x1 - cell.x0));
    const words = cell.text.split(" ");
    if (covers.length > 1 && words.length > 1 && covers.some((c) => NUMERIC.has(c.kind))) {
      const unit = (cell.x1 - cell.x0) / Math.max(1, cell.text.length);
      let at = 0;
      for (const word of words) {
        const place = { x0: cell.x0 + at * unit, x1: cell.x0 + (at + word.length) * unit };
        put(Math.max(last, columnOf(place, columns)), word, cell.words.filter((w) => overlap(w, place) > 0));
        at += word.length + 1;
      }
      continue;
    }
    let k = columnOf(cell, columns);
    // Sem coincidir com a coluna, e ela já tem valor nesta linha: é a seguinte (que está vazia).
    if (k <= last && out[k]!.text && overlap(cell, columns[k]!) <= 0 && k + 1 < columns.length) k++;
    put(k, cell.text, cell.words);
  }
  return out;
}

/** Alarga as colunas com o que está escrito nelas (o título costuma ser mais estreito que os valores). */
function fitColumns(columns: GridColumn[], lines: Line[]): GridColumn[] {
  const fitted = columns.map((c) => ({ ...c }));
  const free = lines.filter((l) => l.cells.length > 1).flatMap((l) => l.cells).filter((cell) => columns.filter((c) => overlap(cell, c) > 0).length <= 1);
  for (let pass = 0; pass < 2; pass++) {
    for (const cell of free) {
      const hits = fitted.filter((c) => overlap(cell, c) > 0);
      if (hits.length !== 1) continue;
      hits[0]!.x0 = Math.min(hits[0]!.x0, cell.x0);
      hits[0]!.x1 = Math.max(hits[0]!.x1, cell.x1);
    }
  }
  return fitted;
}

const CONTINUES = /^(?:[a-zà-ú(]|\d+\s*$)/;
const OPEN_END = /\b(?:de|do|da|dos|das|com|na|no|nas|nos|em|e|ou|para|a|o|ao|c\/|s\/)$/i;

/**
 * Linhas da tabela: cada linha com séries ou repetições é um exercício; os pedaços de nome e de
 * observação que quebraram para cima ou para baixo vão para o exercício mais próximo.
 */
function tableRows(all: Line[], columns: GridColumn[]): TextLine[] {
  // Frase que atravessa várias colunas ("Obs.: aumentar a carga..."): não é linha da tabela.
  const loose = (line: Line) => line.cells.length === 1 && line.cells[0]!.text.split(" ").length > 3 && columns.filter((c) => overlap(line.cells[0]!, c) > 0).length > 1;
  const out: TextLine[] = [];
  let part: Line[] = [];
  for (const line of all) {
    if (!loose(line)) part.push(line);
    else {
      out.push(...rowsOf(part, columns), lineOf(line));
      part = [];
    }
  }
  return [...out, ...rowsOf(part, columns)];
}

type PlacedLine = { line: Line; cells: TextLine[] };

/**
 * Tabela com os valores no meio da altura da linha: a célula que quebrou em duas ("120" / "seg") fica meia
 * linha acima e meia linha abaixo das outras. Linhas tão juntas assim são uma só, lida coluna por coluna.
 */
function mergeHalfLines(placed: PlacedLine[]): PlacedLine[] {
  const groups: PlacedLine[][] = [];
  for (const p of placed) {
    const last = groups.at(-1)?.at(-1);
    if (last && p.line.y - last.line.y <= 0.75 * Math.max(p.line.size, last.line.size)) groups.at(-1)!.push(p);
    else groups.push([p]);
  }
  return groups.map((group) => {
    if (group.length === 1) return group[0]!;
    const y = (group[0]!.line.y + group.at(-1)!.line.y) / 2;
    // "10-" em cima de "12" é "10-12".
    const cells = group[0]!.cells.map((_, k) => {
      const cell = joined(group.map((p) => p.cells[k]!).filter((c) => c.text), " ");
      return { ...cell, text: cell.text.replace(/(\d[-–/])\s+(?=\d)/g, "$1") };
    });
    return { line: { y, size: Math.max(...group.map((p) => p.line.size)), cells: group.flatMap((p) => p.line.cells) }, cells };
  });
}

function rowsOf(lines: Line[], columns: GridColumn[]): TextLine[] {
  if (lines.length === 0) return [];
  const fitted = fitColumns(columns, lines);
  const placed = mergeHalfLines(lines.map((line) => ({ line, cells: placeCells(line, fitted) })));
  const anchors = placed.flatMap((p, i) => (p.cells.some((c, k) => ANCHOR.has(fitted[k]!.kind) && isValue(c.text)) ? [i] : []));
  if (anchors.length === 0) return lines.map((l) => lineOf(l));
  type Row = { parts: Array<Array<TextLine & { y: number }>> };
  const rows = new Map<number, Row>(anchors.map((i) => [i, { parts: placed[i]!.cells.map((c) => (c.text ? [{ y: placed[i]!.line.y, ...c }] : [])) }]));
  const orphans = new Map<number, TextLine[]>();
  // Distância normal entre uma linha e a outra: um pedaço de texto mais perto que isso é da mesma célula.
  const pitch = Math.min(...anchors.slice(1).map((i, n) => placed[i]!.line.y - placed[anchors[n]!]!.line.y));
  for (let k = 0; k < fitted.length; k++) if (fitted[k]!.kind === "dia" || fitted[k]!.kind === "ficha") spreadLabel(k);
  for (let g = 0; g <= anchors.length; g++) {
    const above = g > 0 ? anchors[g - 1]! : null;
    const below = g < anchors.length ? anchors[g]! : null;
    const between = placed.map((p, i) => ({ ...p, i })).slice(above === null ? 0 : above + 1, below === null ? placed.length : below);
    if (between.length === 0) continue;
    for (let k = 0; k < fitted.length; k++) {
      if (fitted[k]!.kind === "dia" || fitted[k]!.kind === "ficha") continue;
      const pieces = between.filter((p) => p.cells[k]!.text);
      if (pieces.length === 0) continue;
      const size = pieces[0]!.line.size;
      const ys = [above === null ? -Infinity : placed[above]!.line.y, ...pieces.map((p) => p.line.y), below === null ? Infinity : placed[below]!.line.y];
      const gaps = ys.slice(1).map((y, n) => y - ys[n]!);
      const tie = 0.12 * size;
      const widest = Math.max(...gaps);
      // O corte entre os dois exercícios é no maior espaço; no empate, o pedaço continua o de cima.
      const breakAt = gaps.findLastIndex((x) => x >= widest - tie);
      // Do mais perto para o mais longe de cada exercício: depois de um pedaço que não é da célula, os seguintes também não são.
      const order = [...pieces.keys()].sort((a, b) => (a < breakAt) === (b < breakAt) ? (a < breakAt ? a - b : b - a) : a - b);
      const stopped = { above: false, below: false };
      for (const n of order) {
        const p = pieces[n]!;
        const { text, words } = p.cells[k]!;
        const toAbove = n < breakAt;
        const target = toAbove ? above : below;
        const side = toAbove ? "above" : "below";
        const chain = toAbove ? gaps.slice(0, n + 1) : gaps.slice(n + 1);
        const before = toAbove ? (rows.get(above!)?.parts[k]?.at(-1)?.text ?? "") : "";
        const near = Math.max(...chain);
        // Bem junto: é a mesma célula. Um pouco mais longe, só se o texto continuar a frase.
        const same = near <= 1.27 * size || (near <= 1.75 * size && near < 0.9 * pitch) || (near <= 2.2 * size && near < 0.6 * pitch) || (near <= 1.5 * size && (CONTINUES.test(text) || OPEN_END.test(before)));
        const own = fitted[k]!.kind === "obs" || !/^obs/i.test(text);
        if (target === null || stopped[side] || !same || !own || headingOf(text) || (NUMERIC.has(fitted[k]!.kind) && !isValue(text))) {
          orphans.set(p.i, [...(orphans.get(p.i) ?? []), { text, words }]);
          stopped[side] = true;
        } else rows.get(target)!.parts[k]!.push({ y: p.line.y, text, words });
      }
    }
  }
  /**
   * Célula que vale para várias linhas ("Terça" ao lado de três exercícios). Escrita no alto, vale dali
   * para baixo; escrita no meio, as linhas acima e abaixo dela são em igual distância.
   */
  function spreadLabel(k: number) {
    const labels = placed.flatMap((p) => (p.cells[k]!.text ? [{ y: p.line.y, ...p.cells[k]! }] : []));
    if (labels.length === 0) return;
    const centered = labels[0]!.y - placed[anchors[0]!]!.line.y > 0.3 * placed[anchors[0]!]!.line.size;
    let at = 0;
    let top = placed[anchors[0]!]!.line.y;
    for (const i of anchors) {
      const y = placed[i]!.line.y;
      const tolerance = 0.3 * placed[i]!.line.size;
      while (at + 1 < labels.length && (centered ? y > 2 * labels[at]!.y - top + tolerance : y >= labels[at + 1]!.y - tolerance)) {
        at++;
        top = y;
      }
      rows.get(i)!.parts[k] = [{ y, text: labels[at]!.text, words: labels[at]!.words }];
    }
  }

  const out: TextLine[] = [];
  let loosePiece = -2;
  for (const i of placed.keys()) {
    const row = rows.get(i);
    if (row) out.push(joined(row.parts.map((part) => joined(part.sort((a, b) => a.y - b.y), " ")), " | "));
    if (!orphans.has(i)) continue;
    const orphan = joined(orphans.get(i)!, " | ");
    // Frase solta que continua na linha de baixo ("Obs.: aumentar a carga quando" / "passar de 12").
    if (loosePiece === i - 1 && CONTINUES.test(orphan.text)) out[out.length - 1] = joined([out[out.length - 1]!, orphan], " ");
    else out.push(orphan);
    loosePiece = i;
  }
  return out;
}

const VOLUME = /\d\s*(?:x\s*(?:\d|falha|m[aá]x)|s[ée]ries)/i;
const LISTED = /^(?:[-•*▪●◦·>»✓–—]|\(?\d{1,2}[.)]\s|\d{1,2}\s*[-–]\s*\p{L})/u;
/** Só números, unidades e rótulos: "80kg descanso 1 min". */
const onlyValues = (text: string) => !/\p{L}{3}/u.test(text.replace(/s[ée]ries?|repeti[cç][oõ]es|reps?|cargas?|pesos?|desc(?:anso)?|intervalo|pausa|seg(?:undos)?|min(?:utos)?|kgs?|falha|cada|lado|por/gi, " "));

/**
 * Texto corrido que quebrou de linha na margem (balão de conversa, bloco de notas): "Remada articulada
 * pegada" / "neutra 4x10 90s". Quebrou se a primeira palavra de baixo não caberia no fim da linha de cima.
 */
function unwrapped(lines: Line[], right: number): TextLine[] {
  const starts = lines.map((l) => textOf(l));
  const capital = (t: string) => /^\P{L}*\p{Lu}/u.test(t) || LISTED.test(t);
  // Numa ficha toda em minúsculas, começar com minúscula não diz nada.
  const capitals = starts.filter(capital).length >= 0.5 * lines.length;
  const out: Array<{ text: TextLine; last: Line }> = [];
  for (const [i, line] of lines.entries()) {
    const above = out.at(-1);
    if (above && continues(above.text.text, above.last, line, starts[i]!)) {
      above.text = joined([above.text, lineOf(line)], " ");
      above.last = line;
    } else out.push({ text: lineOf(line), last: line });
  }
  return out.map((o) => o.text);

  function continues(before: string, above: Line, below: Line, text: string): boolean {
    const size = Math.min(above.size, below.size);
    const first = below.cells[0]!.words[0]!;
    const word = (first.x1 - first.x0) * (first.text.trim().split(/\s/)[0]!.length / Math.max(1, first.text.trim().length));
    const indent = below.cells[0]!.x0 - above.cells[0]!.x0;
    if (Math.abs(above.size - below.size) > 0.2 * size || below.y - above.y > 2 * size || indent < -2 * size || indent > 3 * size) return false;
    if (above.cells.at(-1)!.x1 + 0.2 * size + word < right - 0.3 * size) return false;
    if (isUnitOf(before, text)) return true;
    if (LISTED.test(text) || headingOf(text) || headingOf(before) || readHeader(below.cells.map((c) => c.text))) return false;
    if (onlyValues(text)) return !VOLUME.test(text) || !VOLUME.test(before);
    // Nome de um lado e números do outro: a linha de números já acabou, e a de baixo começa o próximo exercício.
    if (onlyValues(before)) return false;
    const small = /^[\p{Ll}(]/u.test(text) && capitals;
    return VOLUME.test(before) ? small && !VOLUME.test(text) : small || OPEN_END.test(before) || (VOLUME.test(text) && !/\d/.test(before));
  }
}

/** Texto de um bloco: linhas soltas como estão e tabelas com uma linha por exercício. */
function blockText(lines: Line[], carry: { columns: GridColumn[] | null }): TextLine[] {
  const right = Math.max(...lines.flatMap((l) => l.cells.map((c) => c.x1)));
  const headers = new Map<number, NonNullable<ReturnType<typeof gridAt>>>();
  for (let i = 0; i < lines.length; i++) {
    const grid = gridAt(lines, i);
    if (!grid) continue;
    headers.set(grid.from, grid);
    i = grid.to;
  }
  const out: TextLine[] = [];
  let pending: Line[] = [];
  const flush = () => {
    if (pending.length > 0) out.push(...(carry.columns ? tableRows(pending, carry.columns) : unwrapped(pending, right)));
    pending = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const grid = headers.get(i);
    if (grid) {
      flush();
      carry.columns = grid.columns;
      out.push({ text: grid.columns.map((c) => c.title).join(" | "), words: [] });
      i = grid.to;
      continue;
    }
    const line = lines[i]!;
    // "Terça" na coluna do dia é da tabela, não um título. Nem o "seg" que quebrou para baixo de "120", na do descanso.
    const label = carry.columns?.some((c) => (c.kind === "dia" || c.kind === "ficha" || (NUMERIC.has(c.kind) && /^seg$/i.test(line.cells.at(-1)!.text))) && overlap(line.cells.at(-1)!, c) > 0);
    if (line.cells.length <= 2 && !label && headingOf(line.cells.map((c) => c.text).join(" - ")) && !(pending.length > 0 && isUnitOf(textOf(pending.at(-1)!), textOf(line)))) {
      flush();
      out.push(lineOf(line, " - "));
      continue;
    }
    pending.push(line);
  }
  flush();
  return out;
}

/**
 * Linhas da ficha, prontas para a leitura: uma por exercício, com " | " entre as colunas. `gap` é o
 * espaço, em alturas de letra, a partir do qual começa outra coluna.
 */
export function layoutLines(pages: PageWords[], gap = 0.6): TextLine[] {
  const read = pages.map((p, page) => ({ page, height: p.height, lines: linesOf(p.words, gap) }));
  dropRepeated(read);
  // A tabela pode continuar na página seguinte sem repetir o cabeçalho.
  const carry: { columns: GridColumn[] | null } = { columns: null };
  return read.flatMap(({ page, lines }) => blocksOf(lines).flatMap((block) => blockText(block, carry)).map((line) => ({ ...line, page })));
}

export const layoutText = (pages: PageWords[], gap = 0.6): string => layoutLines(pages, gap).map((l) => l.text).join("\n");
