import { normalizeMessage } from "./text-parse";

/**
 * Compara lembranças pelo assunto, sem IA: acha as que falam do que a pessoa perguntou e percebe
 * quando uma nova substitui uma antiga ("prefiro treinar de manhã" → "agora prefiro à noite").
 */

const STOP = new Set(
  "a o as os um uma uns umas de do da dos das em no na nos nas e ou que qual quais quando quanto onde como se por para pra pro com sem ao aos eu voce vc meu minha meus minhas me mim te seu sua isso isto aquilo esse essa aquele aquela este esta sobre lembra lembrar sabe guardou guardada memorizou anotou falei disse contei dia dias hora horas horario agora ja mais muito bem ainda tambem so esta estou ser sou foi era tem tenho ter vou ir coisa algo hoje jeito mesmo entao la ai nao nunca".split(
    " ",
  ),
);
/** Formas que o corte de terminações não junta. */
const SAME: Record<string, string> = { prefiro: "preferir", preferencia: "preferir", preferencias: "preferir", doi: "dor", doem: "dor", doendo: "dor", dores: "dor", dolorido: "dor", dolorida: "dor", viagem: "viajar", viagens: "viajar", corrida: "correr", corro: "correr", durmo: "dormir", sono: "dormir", trampo: "trabalhar", almoco: "almocar", janta: "jantar", horarios: "", musicas: "musica" };

/** Tira plural e terminações comuns: "treinar", "treino" e "treinei" viram "trein". */
function stem(word: string): string {
  const base = SAME[word] ?? word;
  if (base.length <= 3) return base;
  const single = base.length > 4 && base.endsWith("s") ? base.slice(0, -1) : base;
  const cut = single.replace(/(?:ando|endo|indo|aram|eram|iram|ava|ei|ou|ar|er|ir|o|a|e)$/, "");
  return cut.length >= 3 ? cut : single;
}

/** Palavras que identificam o assunto de uma frase. */
export function subjectWords(text: string): string[] {
  const words = normalizeMessage(text).match(/[a-z0-9]+/g) ?? [];
  return [...new Set(words.filter((w) => !STOP.has(w)).map(stem).filter(Boolean))];
}

/** Itens que falam do assunto da pergunta, do mais parecido para o menos. */
export function matchBySubject<T>(items: readonly T[], textOf: (item: T) => string, query: string): T[] {
  const wanted = subjectWords(query);
  if (!wanted.length) return [];
  const needed = wanted.length <= 2 ? wanted.length : Math.ceil(wanted.length * 0.6);
  return items
    .map((item, order) => {
      const words = new Set(subjectWords(textOf(item)));
      return { item, order, hits: wanted.filter((w) => words.has(w)).length };
    })
    .filter((r) => r.hits >= needed)
    .sort((a, b) => b.hits - a.hits || a.order - b.order)
    .map((r) => r.item);
}

/** O que costuma mudar numa preferência: período, dia, horário, número. */
const VALUE = /^(?:manh|tard|noit|madrugad|domin\w*|segund|terc|quart|quint|sext|sabad|\d+\w*)$/;
/** Só um valor vale por vez: quem passou a preferir a noite não prefere mais a manhã. */
const ONE_AT_A_TIME = /\b(?:prefiro|acordo|durmo|moro|peso|meco|almoco|janto|meu objetivo|minha meta)\b/;
const CHANGED = /\b(?:agora|mudei|mudou|passei a|passou a|nao .* mais|em vez de|ao inves de|na verdade|a partir de|voltei a|comecei a|parei de|deixei de)\b/;
const NEGATED = /\b(?:nao|nunca|parei de|deixei de|sem)\b/;

/**
 * A lembrança que a nova frase substitui, se houver. Mesmo assunto com valor diferente ou sentido
 * contrário só troca quando a pessoa indica a mudança ou quando os dois não podem valer juntos.
 */
export function replacedMemory<T extends { content: string }>(memories: readonly T[], text: string): T | null {
  const plain = normalizeMessage(text);
  const words = subjectWords(text);
  const subject = words.filter((w) => !VALUE.test(w));
  const values = words.filter((w) => VALUE.test(w));
  if (!subject.length || !(CHANGED.test(plain) || ONE_AT_A_TIME.test(plain))) return null;
  const negated = NEGATED.test(plain);
  for (const memory of [...memories].reverse()) {
    const old = subjectWords(memory.content);
    const oldSubject = old.filter((w) => !VALUE.test(w));
    if (!oldSubject.length) continue;
    const shared = subject.filter((w) => oldSubject.includes(w)).length;
    const opposite = negated !== NEGATED.test(normalizeMessage(memory.content));
    if (opposite && shared === Math.min(subject.length, oldSubject.length)) return memory;
    const oldValues = old.filter((w) => VALUE.test(w));
    const sameSubject = shared === subject.length && shared === oldSubject.length;
    if (!opposite && sameSubject && values.length && oldValues.length && values.some((v) => !oldValues.includes(v))) return memory;
  }
  return null;
}

/** Guarda a frase sem o "agora", que perde o sentido com o tempo. */
export function lastingText(text: string): string {
  const cut = text.trim().replace(/^(?:agora|na verdade|a partir de agora|de agora em diante)[\s,]+/i, "");
  return cut.length >= 3 ? cut.charAt(0).toUpperCase() + cut.slice(1) : text.trim();
}
