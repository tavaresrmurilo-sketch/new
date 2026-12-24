import { REAL_WORDS } from "./real-words";
import { normalizeMessage } from "./text-parse";

/**
 * Leitura tolerante do que a pessoa escreveu: abreviações ("hj", "oq") e erros de digitação
 * ("trieno", "almosso") viram as palavras que o assistente conhece. Serve só para entender o
 * pedido: títulos e lembranças sempre saem do texto original.
 */

const SHORT: Record<string, string> = {
  hj: "hoje", oje: "hoje", amn: "amanha", amnh: "amanha", amanh: "amanha", ontem: "ontem", ont: "ontem",
  vc: "voce", vcs: "voces", ce: "voce", oq: "o que", oque: "o que", oqe: "o que", q: "que", qe: "que",
  qto: "quanto", qnto: "quanto", qt: "quanto", qta: "quanta", qtos: "quantos", qts: "quantos", qtas: "quantas", qntos: "quantos",
  qdo: "quando", qnd: "quando", qndo: "quando", ql: "qual", cmo: "como", cm: "como", pq: "por que", pqe: "por que",
  tb: "tambem", tbm: "tambem", tmb: "tambem", to: "estou", tou: "estou", ta: "esta", tava: "estava", tamo: "estamos",
  mto: "muito", mt: "muito", mta: "muita", msm: "mesmo", dps: "depois", dpois: "depois", agr: "agora", agra: "agora", dai: "",
  blz: "beleza", vlw: "valeu", obg: "obrigado", obgd: "obrigado", pf: "por favor", pfv: "por favor", pfvr: "por favor", plmds: "",
  pra: "para", pro: "para o", pros: "para os", pras: "para as", p: "para", num: "nao", naum: "nao", n: "nao", nn: "nao", ñ: "nao",
  cmg: "comigo", hrs: "horas", hs: "horas", min: "minutos", mins: "minutos", rs: "", kkk: "", kk: "", haha: "", né: "", ne: "", ai: "",
  eh: "e", soh: "so", jah: "ja", cê: "voce", td: "tudo", nd: "nada", smp: "sempre", dms: "demais", msg: "mensagem", add: "adicionar",
  fds: "fim de semana", findi: "fim de semana", findis: "fim de semana", rango: "comida", flw: "tchau", tmj: "valeu", mano: "", mds: "", aff: "", affs: "", neh: "", tlgd: "",
  janta: "jantar", niver: "aniversario", aniver: "aniversario", facul: "faculdade", trampo: "trabalho", malhar: "treinar", malhei: "treinei", malho: "treino", academ: "academia", gym: "academia",
};

/** Palavras do app que valem a pena reconhecer mesmo com erro de digitação. */
const KNOWN = `treino treinos treinar treinei treinando academia musculação exercício exercícios ficha fichas série séries repetições carga cargas
descanso descansar folga alongamento agachamento supino corrida caminhada comer comendo fome almoço almoçar almoçando jantar lanche lanchar café manhã
refeição refeições comida cardápio receita receitas cozinhar preparar preparo ingrediente ingredientes geladeira despensa compras comprar comprei mercado
agenda compromisso compromissos calendário marcar marcado marcada reunião consulta dentista aniversário horário horários tarefa tarefas pendência
pendências pendente lembrete lembretes lembrar lembre lembra lembrança lembranças esquecer esquece esqueça dormir dormindo sono hidratação cansado cansada
recuperação prontidão semana evolução evoluindo evoluir progresso resumo relatório recorde recordes objetivo objetivos alergia alergias alérgico alérgica
amanhã domingo sábado fim cancelar cancela apagar agendar criar adicionar organizar quanto quantos quando rápido rápida parecido parecida outro outra
primeiro primeira terceiro terceira próximo próxima último última conversa conversamos prefiro gosto`
  .split(/\s+/)
  .map((w) => w.normalize("NFC"));

/** Escrita pelo som: "almosso" e "almoço" ficam iguais. */
function sound(word: string): string {
  return normalizeMessage(
    word
      .normalize("NFC")
      .toLowerCase()
      .replace(/ç|ss|sc(?=[eiéíê])|c(?=[eiéíê])|z/g, "s")
      .replace(/ch/g, "x")
      .replace(/qu(?=[eiéíê])/g, "k")
      .replace(/g(?=[eiéíê])/g, "j"),
  ).replace(/(.)\1/g, "$1");
}

/** Letras trocadas, faltando, sobrando ou invertidas entre duas palavras (para de contar em `max`). */
export function typoDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, rows[i - 2]![j - 2]! + 1);
      row[j] = d;
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

/** Depois destas palavras vem um infinitivo: "posso come" e "vou treina" perderam só o "r". */
const BEFORE_VERB = new Set("posso pode vou vai quero quer para preciso consigo devo podemos vamos queria bora".split(" "));
const VERBS = new Set("comer fazer treinar preparar cozinhar almocar jantar lanchar dormir descansar beber tomar organizar comprar marcar agendar criar cancelar mudar trocar ver saber correr caminhar alongar estudar registrar anotar".split(" "));

const KNOWN_PLAIN = new Map(KNOWN.map((w) => [normalizeMessage(w), sound(w)]));

/** A palavra conhecida mais próxima de uma palavra com erro, ou ela mesma quando não há dúvida. */
function fixTypo(raw: string): string {
  const plain = normalizeMessage(raw);
  if (plain.length < 5 || KNOWN_PLAIN.has(plain) || REAL_WORDS.has(plain) || !/^[a-z]+$/.test(plain)) return plain;
  const heard = sound(raw);
  let best: { word: string; d: number } | null = null;
  let tie = false;
  for (const [word, key] of KNOWN_PLAIN) {
    if (word.length < 4) continue;
    const allowed = Math.min(word.length, plain.length) >= 9 ? 2 : 1;
    // A primeira letra quase nunca erra (menos quando as duas primeiras vêm trocadas).
    if (word[0] !== plain[0] && key[0] !== heard[0] && word[0] !== plain[1]) continue;
    const d = key === heard ? 0 : Math.min(typoDistance(plain, word, allowed), typoDistance(heard, key, allowed));
    if (d > allowed) continue;
    if (!best || d < best.d) {
      best = { word, d };
      tie = false;
    } else if (d === best.d && word !== best.word) tie = true;
  }
  return best && !tie ? best.word : plain;
}

/** Texto para entender o pedido: minúsculas, sem acentos nem pontuação, com abreviações e erros resolvidos. */
export function plainWords(message: string): string {
  const out: string[] = [];
  // "obrigadooo" e "diaaa": letra esticada conta uma vez.
  const text = message.normalize("NFC").toLowerCase().replace(/(\p{L})\1{2,}/gu, "$1");
  for (const token of text.match(/\d{1,2}:\d{2}|\d+(?:[.,/]\d+)+|\d{1,2}h\d{0,2}(?![a-z])|[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*|\d+/gu) ?? []) {
    const plain = normalizeMessage(token);
    const short = SHORT[plain] ?? SHORT[token];
    if (short !== undefined) {
      if (short) out.push(short);
      continue;
    }
    const cut = `${plain}r`;
    if (VERBS.has(cut) && BEFORE_VERB.has(out.at(-1)?.split(" ").at(-1) ?? "")) out.push(cut);
    else out.push(plain.includes("-") ? plain.replace(/-/g, " ") : fixTypo(token));
  }
  return out.join(" ").replace(/\s+/g, " ").trim();
}
