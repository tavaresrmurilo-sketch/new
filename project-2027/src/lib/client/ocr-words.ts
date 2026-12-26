import type { Box } from "@/lib/client/image-clean";
import type { PageWords, Word } from "@/lib/training/sheet-layout";
import { fixWord, type Vocabulary } from "@/lib/training/sheet-words";

/** O que se usa do resultado do Tesseract: as palavras de cada linha, com a posição e a linha de base. */
type OcrLine = { baseline: Box; bbox: Box; rowAttributes: { rowHeight: number }; words: Array<{ text: string; confidence: number; bbox: Box }> };
export type OcrBlock = { paragraphs: Array<{ lines: OcrLine[] }> };

/** Altura da letra (corpo da fonte) a partir da altura da linha medida pelo Tesseract. */
const BODY = 1.05;

/** Inclinação das linhas conforme a altura na página: numa foto, o alto e o pé inclinam diferente. */
function tilt(lines: OcrLine[], width: number): (y: number) => number {
  const points = lines
    .map((l) => ({ w: l.baseline.x1 - l.baseline.x0, y: (l.baseline.y0 + l.baseline.y1) / 2, slope: (l.baseline.y1 - l.baseline.y0) / Math.max(1, l.baseline.x1 - l.baseline.x0) }))
    .filter((p) => p.w > width * 0.2 && Math.abs(p.slope) < 0.1);
  if (points.length === 0) return () => 0;
  const total = points.reduce((t, p) => t + p.w, 0);
  const my = points.reduce((t, p) => t + p.w * p.y, 0) / total;
  const ms = points.reduce((t, p) => t + p.w * p.slope, 0) / total;
  const spread = points.reduce((t, p) => t + p.w * (p.y - my) ** 2, 0);
  const change = points.length >= 4 && spread > 0 ? points.reduce((t, p) => t + p.w * (p.y - my) * (p.slope - ms), 0) / spread : 0;
  return (y) => ms + change * (y - my);
}

/** Trocas comuns do leitor de imagem nos números da ficha: "Lmin30" é 1min30, "20Kk9" é 20kg, "8Xx30" é 8x30. */
export function fixNumbers(raw: string): string {
  let t = raw
    .replace(/^[“”"'‘’«»`´_]+(?=[\p{L}\d])/u, "")
    .replace(/^(\()([^()]*)[,.;]$/, "$1$2)")
    .replace(/^[LlI|](?=1(?:min|'|:))/, "")
    .replace(/^[.,]?[LlIi|1][uil]?(?=min)/, "1")
    // Zero lido duas vezes: "6O0s" é 60s. E "8alo" é "8 a 10".
    .replace(/^([3-9])(?:[oO]0|0[oO]|[oO]{2})(?=s?$)/, "$10")
    .replace(/^(\d{1,2}|B)a[lI1|][oO0]$/, (_, from: string) => `${from === "B" ? 8 : from} a 10`)
    .replace(/^S(?=[xX]\d)/, "5")
    .replace(/^B(?=[kK][gq9]$)/, "8")
    .replace(/^\p{Lu}(?=\d{1,3}(?:[.,]\d)?[kK][gq9]$)/u, "");
  if (/^[LlI|]\d/.test(t)) t = `1${t.slice(1)}`;
  if (/^[OoQ0](?:[LlI|]{1,2}|\d)[.)]?$/.test(t)) t = t.replace(/^[OoQ]/, "0").replace(/[LlI|]{1,2}(?=[.)]?$)/, "1");
  t = t.replace(/(?<=\d[xX])[lI|](?=\d)/g, "1").replace(/(?<=\d)[oO](?=[\dkKsm]|$)/g, "0").replace(/^S(?=[kK]{1,2}[gq9]\b)/, "5");
  t = t.replace(/(\d)\s*[kK]{1,2}[gq9]{1,2}(?=$|[^\p{L}\d])/gu, "$1kg").replace(/^[kK]{1,2}[gq9]{1,2}$/, "kg");
  // Repetições e carga coladas: "3x157,5kg" é 3x15 com 7,5 kg (ninguém faz 157 repetições).
  return t.replace(/(?<=\d)[xX]{2}(?=\d)/g, "x").replace(/^(\d)%$/, "$1x").replace(/^(\d{1,2}x[1-3]\d)(\d{1,3}(?:[.,]\d)?kg)$/, "$1 $2");
}

/** "8-10" sem o traço, colado: "810". Ninguém faz 810 repetições nem usa essa carga. */
const RANGE_WITHOUT_DASH = /^(?:(6|8)(8|10|12)|(10)(12|15)|(12)(15)|(15)(20))$/;

/** "45s" sai como "455" ou "458": vira o descanso, mas com pouca certeza, para a pessoa conferir. */
export const SECONDS_AS_DIGIT = /^(30|45|60|75|90)[58]s?$/;
/** Certeza do conserto: quando os outros descansos da página estão em segundos ("60s"), quase nenhuma dúvida. */
const GUESSED = 50;
const GUESSED_BY_CONTEXT = 85;

/** Palavras reconhecidas na imagem, com a posição já endireitada, prontas para montar as linhas da ficha. */
export function wordsFromOcr(blocks: OcrBlock[], width: number, height: number, vocabulary: Vocabulary): PageWords {
  const lines = blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  const slope = tilt(lines, width);
  // O tamanho medido oscila de linha para linha (só maiúsculas, sem letras com perna): perto do normal, vale o normal.
  const middleOf = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
  const usual = middleOf(lines.map((l) => l.rowAttributes.rowHeight));
  const tallest = (l: OcrLine) => Math.max(...l.words.map((w) => w.bbox.y1 - w.bbox.y0));
  const common = middleOf(lines.map(tallest));
  // Também vale o normal quando a linha saiu alta (juntou uma célula que quebrou em duas), mas as palavras dela não são.
  const sizeOf = (l: OcrLine) => {
    const h = l.rowAttributes.rowHeight;
    return BODY * (h > 0.7 * usual && (h < 1.35 * usual || tallest(l) < 1.15 * common) ? usual : h);
  };
  const inSeconds = lines.flatMap((l) => l.words).filter((w) => /^\d{2,3}s$/i.test(fixNumbers(w.text.trim()))).length >= 2;
  const words = lines.flatMap((line): Word[] => {
    const own = (line.baseline.y1 - line.baseline.y0) / Math.max(1, line.baseline.x1 - line.baseline.x0);
    return line.words.flatMap((w, n) => {
      // Restos da grade e sujeira da foto: traços soltos e símbolos sem letra nem número.
      let text = fixWord(fixNumbers(w.text.replace(/[|¦]+/g, "").trim()), w.confidence, vocabulary);
      let confidence = w.confidence;
      if (SECONDS_AS_DIGIT.test(text)) {
        text = text.replace(SECONDS_AS_DIGIT, "$1s");
        confidence = inSeconds ? GUESSED_BY_CONTEXT : GUESSED;
      }
      const range = text.length > 2 ? text.match(RANGE_WITHOUT_DASH) : null;
      if (range) {
        text = range.slice(1).filter(Boolean).join("-");
        confidence = Math.min(confidence, GUESSED);
      }
      // "8 a 10" sai como "8 alo".
      if (/^al[oO0]$/.test(text) && /^\d{1,2}$/.test(line.words[n - 1]?.text ?? "")) text = "a 10";
      const before = line.words[n - 1];
      const after = line.words[n + 1];
      // O ponto do meio, entre as séries, as repetições e a carga, sai como "+".
      if (text === "+" && before && after && /\p{L}["']?$|["']$/u.test(before.text) && (/^\d/.test(after.text) || /^(?:desc|int|pausa|carga|peso)/i.test(after.text))) text = "·";
      if (/^[sS]$/.test(text) && /^s[ée]ries?/i.test(after?.text ?? "")) text = "5";
      // Título em letra grande e borrada: "Tião B - COSTAS" é o Treino B.
      if (n === 0 && w.confidence < 60 && /^T\p{L}{2,6}$/u.test(text) && /^[A-H][:)]?$/.test(after?.text ?? "") && (!line.words[2] || /^[-–—(:|]/.test(line.words[2].text))) text = "Treino";
      // Traço entre duas palavras ("SEGUNDA - PEITO") é da ficha; longe delas, é um pedaço da grade.
      const near = line.rowAttributes.rowHeight * 0.9;
      const dash = /^[–—-]$/.test(text) && !!before && !!after && w.bbox.x0 - before.bbox.x1 < near && after.bbox.x0 - w.bbox.x1 < near;
      if (dash) text = "-";
      else if (!/[\p{L}\p{N}]/u.test(text) && !/^[-+*"'·]$/.test(text)) return [];
      // "Séries: 4 • Repetições: 12": o ponto do meio sai como "4º".
      if (n > 0 && after && /^\d{1,3}[º°.]$/.test(text) && /^(?:rep|carga|peso|int|desc|s[ée]r|tempo|obs)/i.test(after.text)) text = text.slice(0, -1);
      if (w.confidence < 25 && text.length <= 2 && !/\d/.test(text)) return [];
      if (/^[-+*]$/.test(text) && w.confidence < 60 && /^\d/.test(after?.text ?? "")) return [];
      // Marcador de lista lido como letra: "e Agachamento livre", "+ Supino".
      if (n === 0 && /^[eo+*©®°¢«»-]$/i.test(text) && /^[\p{Lu}(]/u.test(line.words[1]?.text ?? "")) return [];
      const middle = (w.bbox.x0 + w.bbox.x1) / 2;
      const size = sizeOf(line);
      const base = line.baseline.y0 + own * (middle - line.baseline.x0);
      // Célula que quebrou em duas linhas ("120" em cima de "seg"): o leitor a põe na linha do meio, mas ela está meia linha acima.
      const tail = /[gjpqyç,;()]/.test(text) ? 0.2 * size : 0;
      const foot = w.bbox.y1 - tail;
      const tall = foot - w.bbox.y0;
      const apart = (o: number, height: number) => Math.abs(o - base) > 0.35 * size && height > 0.4 * size && height < 0.85 * size;
      let y = /[\p{L}\p{N}]/u.test(text) && apart(foot, tall) ? foot : base;
      // A primeira palavra pode sair esticada até a linha de baixo: fica na altura da vizinha, que começa junto com ela.
      if (y === base && tall >= 0.85 * size)
        for (const [o, space] of [[before, w.bbox.x0 - (before?.bbox.x1 ?? 0)], [after, (after?.bbox.x0 ?? 0) - w.bbox.x1]] as const) {
          if (!o || space > 0.6 * size || Math.abs(o.bbox.y0 - w.bbox.y0) > 0.15 * size) continue;
          const level = o.bbox.y1 - (/[gjpqyç,;()]/.test(o.text) ? 0.2 * size : 0);
          if (level < foot && apart(level, level - o.bbox.y0)) y = level;
        }
      return [{ text, x0: w.bbox.x0, x1: w.bbox.x1, y: y - slope(y) * (middle - width / 2), size, confidence }];
    });
  });
  return { width, height, words };
}
