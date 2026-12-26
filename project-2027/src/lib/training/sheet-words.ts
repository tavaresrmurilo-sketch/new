import { strip } from "./sheet-columns";

/**
 * Palavras das fichas de academia. Servem para consertar o que o leitor de imagem trocou ou colou:
 * "Agarhamento" → "Agachamento", "Supinoreto" → "Supino reto". Uma palavra que já existe aqui, ou que
 * não se parece com nenhuma, fica exatamente como foi lida.
 */
const WORDS = `
arnold zottman yates spider pistol swing turco good morning caneleira caixote remo pêndulo cunha jump landmine
abdominal abdominais abdômen abdução abdutora abdutor adução adutora adutor afundo agachamento alongamento alternado alternada antebraço aparelho apoio aquecimento articulado articulada assistida assistido aterrissagem avanço
banco barra barras bicicleta bíceps bike braço braços bulgaro búlgaro burpee
cadeira caminhada canivete cavalinho circuito coice concentrada concentrado contração controlada corda corrida costas coxa coxas crossover cruzado crucifixo
declinado declinada deitado deitada desenvolvimento direta direito dorsal elástico elevação elíptico encolhimento ergométrica escada escalador esteira extensão extensora
face figura flexão flexora fechada fechado francês francesa frontal frente glúteo glúteos goblet graviton guiada guiado gêmeos
hack halter halteres horizontal inclinado inclinada inferior inferiores infra intervalada inversa inverso invertida invertido isometria isométrica
joelho joelhos kettlebell lateral leg levantamento livre lombar
machine máquina martelo mesa militar mobilidade mochila morto movimento
neutra neutro oblíquo ombro ombros overhead
panturrilha panturrilhas paralela paralelas passada passadas pegada peito peitoral peck pélvica perna pernas polia polichinelo ponte posterior posteriores prancha press pronada pronado pullover pulldown pulley puxada puxador
quadríceps quadril remada remador reta reto romeno rosca rotação salto saltos scott sentado sentada serrote simultânea simultâneo smith solo stiff subida sumô superior superiores supinada supinado supino supra
terra testa tornozelo trapézio tríceps triângulo tronco unilateral vertical voador
academia aluno aluna carga cargas descanso dias duração exemplo execução exercício exercícios ficha grupo grupos hipertrofia inicial intervalo intervalos iniciante intermediário avançado
manter minuto minutos muscular musculação nível objetivo observação observações orientação orientações pausa peso professor programa recuperação repetição repetições reps rotina segundo segundos semana semanas série séries tempo treino treinos treinamento técnica validade
segunda terça quarta quinta sexta sábado domingo feira
cada com contrair descer devagar durante falha leve lento lenta moderado moderada pesado próximo subir última último
`;

/** Palavras curtas que ligam as outras: só entram na separação de palavras coladas. */
const LINKS = ["de", "do", "da", "na", "no", "em", "e", "com", "ao", "a", "o", "para"];

export type Vocabulary = { words: Map<string, string>; byLength: Map<number, string[]>; shapes: Map<string, string> };

/** Letras que, na imagem, são o mesmo desenho: "péivica" e "pélvica", "Amold" e "Arnold". */
const shape = (plain: string) => plain.replace(/rn/g, "m").replace(/[l1!|]/g, "i").replace(/0/g, "o");

/** Vocabulário das fichas, com as palavras dos exercícios da biblioteca e dos já criados pela pessoa. */
export function sheetVocabulary(names: string[] = []): Vocabulary {
  const words = new Map<string, string>();
  for (const w of [...WORDS.split(/\s+/), ...names.flatMap((n) => n.toLowerCase().split(/[^\p{L}]+/u))]) {
    if (w.length >= 3 && !words.has(strip(w))) words.set(strip(w), w);
  }
  const byLength = new Map<number, string[]>();
  const shapes = new Map<string, string>();
  for (const w of words.keys()) {
    byLength.set(w.length, [...(byLength.get(w.length) ?? []), w]);
    shapes.set(shape(w), w);
  }
  return { words, byLength, shapes };
}

/** Trocas, faltas e sobras de letras entre duas palavras, até o limite. */
function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let lowest = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      next.push(cost);
      lowest = Math.min(lowest, cost);
    }
    if (lowest > limit) return limit + 1;
    row = next;
  }
  return row[b.length]!;
}

/** "deitada" e "deitado", "barra" e "barras" são palavras certas, não erros de leitura. */
const sameStem = (a: string, b: string) => a.replace(/(?:os|as|es|[oaes])$/, "") === b.replace(/(?:os|as|es|[oaes])$/, "");

/** Separa palavras coladas quando o trecho inteiro é feito de palavras conhecidas. */
function splitGlued(word: string, { words }: Vocabulary): string[] | null {
  const best: Array<string[] | null> = [[]];
  for (let end = 1; end <= word.length; end++) {
    best[end] = null;
    for (let start = Math.max(0, end - 16); start < end; start++) {
      const head = best[start];
      const piece = word.slice(start, end);
      if (!head || !(LINKS.includes(piece) || (piece.length >= 3 && words.has(piece)))) continue;
      if (!best[end] || head.length + 1 < best[end]!.length) best[end] = [...head, piece];
    }
  }
  const parts = best[word.length];
  return parts && parts.length >= 2 && parts.some((p) => p.length >= 4) ? parts.map((p) => words.get(p) ?? p) : null;
}

/** A palavra da ficha mais parecida, com uma ou duas letras de diferença (null quando não há, ou há mais de uma). */
function nearest(plain: string, vocabulary: Vocabulary, limit = plain.length >= 8 ? 2 : 1): { word: string; d: number } | null {
  let near: { word: string; d: number; tied: boolean } | null = null;
  for (let length = plain.length - limit; length <= plain.length + limit; length++) {
    for (const candidate of vocabulary.byLength.get(length) ?? []) {
      const d = distance(plain, candidate, limit);
      if (d > limit) continue;
      if (sameStem(plain, candidate)) return null;
      if (!near || d < near.d) near = { word: candidate, d, tied: false };
      else if (d === near.d) near.tied = true;
    }
  }
  return near && !near.tied ? { word: vocabulary.words.get(near.word)!, d: near.d } : null;
}

/** Palavra de ficha que esta parece ser, para perguntar à pessoa ("pulle" pode ser "pulley"). */
export const nearWord = (word: string, vocabulary: Vocabulary): string | null =>
  word.length < 5 || vocabulary.words.has(word) ? null : (nearest(word, vocabulary, 1)?.word ?? null);

const styled = (like: string, word: string) => (like === like.toUpperCase() ? word.toUpperCase() : /^\p{Lu}/u.test(like) ? word.charAt(0).toUpperCase() + word.slice(1) : word);

/**
 * Conserta uma palavra lida numa imagem. `confidence` é a certeza do leitor (0 a 100): com certeza alta
 * a palavra só é separada, nunca trocada.
 */
export function fixWord(text: string, confidence: number, vocabulary: Vocabulary): string {
  // "pu!ley", "pisto!": o "l" sai como "!" (mas "Bons treinos!" termina com ponto de exclamação mesmo).
  const raw = /^\p{L}[\p{L}!]*!\p{L}*$/u.test(text) && !vocabulary.words.has(strip(text.replace(/!$/, ""))) ? text.replace(/!/g, "l") : text;
  const m = raw.match(/^([^\p{L}]*)(\p{L}[\p{L}'’-]*\p{L})([^\p{L}]*)$/u);
  if (!m) return raw;
  const word = m[2]!;
  const plain = strip(word);
  if (plain.length < 5 || vocabulary.words.has(plain)) return raw;
  const glued = plain.length >= 8 ? splitGlued(plain, vocabulary) : null;
  if (glued) return `${m[1]}${glued.map((p, i) => (i === 0 || word === word.toUpperCase() ? styled(word, p) : p)).join(" ")}${m[3]}`;
  const alike = vocabulary.shapes.get(shape(plain));
  if (alike) return `${m[1]}${styled(word, vocabulary.words.get(alike)!)}${m[3]}`;
  if (confidence >= 88) return raw;
  const near = nearest(plain, vocabulary);
  return near ? `${m[1]}${styled(word, near.word)}${m[3]}` : raw;
}
