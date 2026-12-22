/**
 * Recuperação explícita, somente leitura. Não interpreta texto antigo como comando,
 * nem confirma ou repete ações. As linhas devem vir do banco da conta autenticada.
 */
export const RECALL_ACTION_TYPES = ["tarefa", "compromisso", "ficha", "rotina_treino", "descanso"] as const;

type RecallAction = {
  type: string;
  summary: string;
  status: string;
  createdAt: Date;
};

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = (s: string) => normalize(s).match(/[a-z0-9]+/g) ?? [];
const ignored = new Set("a o as os de do da dos das e em no na nos nas um uma uns umas que eu voce vc tu me meu minha meus minhas seu sua seus suas ja tinha tem foi fez fiz agendou agendamos marcou marcamos criou criamos anotou anotamos combinou combinado organizou para por com sobre qual quando onde como lembra lembro lembro se aquilo isso aquele aquela ontem hoje anterior passado ultima ultimo".split(" "));
const aliases: Record<string, string> = { treinos: "treino", fichas: "ficha", pernas: "perna", tarefas: "tarefa", compromissos: "compromisso", eventos: "compromisso", evento: "compromisso", agenda: "compromisso" };
const terms = (s: string) => [...new Set(words(s).filter((w) => w.length > 1 && !ignored.has(w)).map((w) => aliases[w] ?? w))];

const labels: Record<string, string> = {
  tarefa: "tarefa",
  compromisso: "compromisso agenda",
  ficha: "ficha treino",
  rotina_treino: "rotina treino",
  descanso: "descanso treino",
};

export function isMemoryListQuestion(message: string): boolean {
  const n = normalize(message).trim();
  return /^(?:o que|oque)\s+(?:(?:voce|vc)\s+)?(?:lembra|sabe|guardou|memorizou)\s+(?:de|sobre)\s+mim[?.!]*$/.test(n)
    || /^(?:quais (?:sao )?)?(?:as )?(?:suas|tuas|minhas) lembrancas[?.!]*$/.test(n);
}

/** Só perguntas explícitas, não pedidos como "lembre que..." ou "lembra de me avisar". */
export function recallQuery(message: string): string[] | null {
  const n = normalize(message).trim();
  const m = /^(?:(?:voce|vc|tu)\s+)?(?:se\s+)?lembra\s+(?:d[oa]s?\s+|de\s+)(.+)$/.exec(n);
  if (!m || /^(?:me |avisar\b|criar\b|marcar\b|agendar\b|fazer\b|guardar\b)/.test(m[1])) return null;
  if (!/[?]/.test(n) && !/^(?:voce|vc|tu)\b/.test(n) && !/\b(?:agendou|marcou|criou|anotou|combinou)\b/.test(n)) return null;
  const query = terms(m[1]);
  return query.length ? query : null;
}

export const safeText = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 300).replace(/[\\\x60*_[\]<>~|]/g, "\\$&");

export function formatSavedMemories(memories: readonly string[]): string {
  if (!memories.length) return "Ainda não há lembranças confirmadas. Diga, por exemplo: **Lembre que eu prefiro treinar de manhã**. Vou pedir confirmação antes de guardar.";
  return ["Estas são as lembranças que você confirmou:", "", ...memories.map((m) => "- " + safeText(m)), "", "Você pode apagá-las em [Ajustes › Assistente](/ajustes#assistente)."].join("\n");
}

export function formatActionRecall(query: readonly string[], actions: readonly RecallAction[], nowMs: number, ttlMs: number): string {
  const found = actions.filter((a) => {
    if (!RECALL_ACTION_TYPES.some((type) => type === a.type)) return false;
    const indexed = new Set(terms(a.summary + " " + labels[a.type]));
    return query.length > 0 && query.every((w) => indexed.has(w));
  }).slice(0, 3);
  if (!found.length) return "Não encontrei uma ação correspondente no seu histórico recente. Pode me dizer o nome ou a data? Você também pode conferir a [Agenda](/agenda) e suas conversas no Histórico.";
  const status = (a: RecallAction) => {
    switch (a.status) {
      case "confirmada": return "confirmada na época";
      case "cancelada": return "cancelada";
      case "expirada": return "expirou sem confirmação";
      case "falhou": return "não foi concluída";
      case "executando": return "confirmação em andamento";
      case "pendente": return nowMs - a.createdAt.getTime() > ttlMs ? "expirou sem confirmação" : "aguardando confirmação";
      default: return "estado desconhecido";
    }
  };
  return ["Encontrei no seu histórico:", "", ...found.map((a) => "- " + safeText(a.summary) + " — **" + status(a) + "**."), "", "Esse é o registro da ação anterior, não uma confirmação de que ela continua vigente. Confira os dados atuais na [Agenda](/agenda) ou em [Treino](/treino). Não alterei nada."].join("\n");
}

/** Reconhece apenas datas curtas; nunca usa conteúdo do histórico como instrução livre. */
const SHORT_DATE = "(?:hoje|amanha|depois de amanha|segunda(?:-feira)?|terca(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|sabado|domingo)";
const shortDate = new RegExp("^(?:e\\s+)?(" + SHORT_DATE + ")[?.!]*$");
const workoutQuestion = new RegExp("^(?:qual (?:e )?o meu treino|qual (?:e )?meu treino|meu treino|o que vou treinar|o que eu treino|me mostra (?:o )?meu treino)(?: (?:de |para )?" + SHORT_DATE + ")?[?.!]*$");
const agendaQuestion = new RegExp("^(?:quais (?:sao )?meus compromissos|o que tenho na agenda|o que eu tenho na agenda|minha agenda|me mostra (?:a )?minha agenda)(?: (?:de |para )?" + SHORT_DATE + ")?[?.!]*$");
type HistoryTurn = { role: string; content: string };

/** Continua consultas curtas de data, inclusive uma sequência de "e amanhã?", sem repetir escritas. */
export function resolveReadOnlyFollowup(history: readonly HistoryTurn[], message: string): string {
  const next = shortDate.exec(normalize(message).trim());
  if (!next) return message;
  for (let i = history.length - 2; i >= Math.max(0, history.length - 8); i -= 2) {
    if (history[i]?.role !== "user" || history[i + 1]?.role !== "assistant") break;
    const previous = normalize(history[i].content).trim();
    if (workoutQuestion.test(previous)) return "Qual é meu treino " + next[1] + "?";
    if (agendaQuestion.test(previous)) return "Quais são meus compromissos " + next[1] + "?";
    if (!shortDate.test(previous)) break;
  }
  return message;
}

/** Completa exclusivamente uma proposta de compromisso que ainda estava pedindo data. */
export function resolveEventFollowup(history: readonly HistoryTurn[], message: string): string {
  const previous = history[history.length - 2];
  const reply = history[history.length - 1];
  if (previous?.role !== "user" || reply?.role !== "assistant" ||
      !reply.content.startsWith("Para qual dia? Escreva, por exemplo: **marcar consulta no dentista")) return message;
  // O histórico não é um comando genérico: só autoriza recuperar o último pedido explícito.
  if (!/^(?:(?:quero|pode|voce pode|preciso)\s+)?(?:marcar|marque|agend(?:ar|e)|cri(?:ar|e)|adicion(?:ar|e))\s+.+/i.test(normalize(previous.content).trim())) return message;
  const date = normalize(message).trim();
  const dateOnly = new RegExp("^(?:(?:para|pra|no|na)\\s+)?(?:" + SHORT_DATE + "|(?:dia\\s+)?\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?)(?:\\s+(?:as\\s+)?\\d{1,2}(?::\\d{2}|h\\d{0,2})?)?[.!?]*$");
  if (!dateOnly.test(date)) return message;
  return previous.content.trim().replace(/[.?!]+$/, "") + " " + message.trim();
}

/** Respostas sociais breves; uma saudação seguida de pedido continua no fluxo normal. */
export function localSocialReply(message: string): string | null {
  const n = normalize(message).trim().replace(/[.!?]+$/, "").trim();
  if (/^(?:oi|ola|e ai|bom dia|boa tarde|boa noite|tudo bem|oi tudo bem|ola tudo bem)$/.test(n)) {
    const greeting = /^(bom dia|boa tarde|boa noite)$/.test(n) ? message.trim().replace(/[.!?]+$/, "") : "Olá";
    return greeting + "! Posso te ajudar a organizar o dia, consultar os treinos ou lembrar de algo que você salvou. O que vamos fazer?";
  }
  if (/^(?:obrigad[oa]|muito obrigad[oa]|valeu|vlw|brigad[oa]|obg|show|beleza)$/.test(n)) return "Por nada! Se precisar, posso consultar suas tarefas, sua agenda ou seus treinos.";
  if (/^(?:tchau|ate logo|ate mais)$/.test(n)) return "Até mais! Quando voltar, podemos continuar falando sobre sua rotina.";
  if (/^(?:quem e voce|o que voce consegue fazer|o que voce faz|voce e uma ia|como voce funciona)$/.test(n)) {
    return "Sou o assistente do PROJECT 2027. Neste modo, uso regras e os dados do app, sem recorrer a um modelo de IA externo. Posso consultar agenda, tarefas e treinos, recuperar lembranças que você confirmou e preparar ações para sua aprovação. Não sei tudo e não invento respostas.";
  }
  return null;
}

/** Consulta uma preferência de rotina salva, sem adivinhar nem aplicar mudanças automaticamente. */
export function routinePreferenceReply(message: string, memories: readonly string[]): string | null {
  const n = normalize(message).trim();
  if (!/^(?:qual (?:e )?(?:o )?(?:meu )?horario (?:que )?(?:eu )?prefiro treinar|(?:quando|a que horas|em que horario) (?:eu )?prefiro treinar|qual (?:e )?minha preferencia (?:de|sobre) treino|(?:voce )?lembra da minha preferencia (?:de|sobre) treinar)[?.!]*$/.test(n)) return null;
  const matches = memories.filter((m) => /\b(treinar|treino|academia)\b/.test(normalize(m)) && /\b(prefiro|preferencia|gosto)\b/.test(normalize(m))).slice(0, 5);
  if (!matches.length) return "Não encontrei uma preferência de treino confirmada. Você pode dizer: **Lembre que eu prefiro treinar de manhã**. Vou pedir sua confirmação antes de guardar.";
  return ["Encontrei estas preferências de treino que você confirmou:", "", ...matches.map((m) => "- " + safeText(m)), "", "Não alterei sua ficha nem sua agenda."].join("\n");
}

/** Consultas compostas explícitas, somente leitura, sem misturar com comandos de escrita. */
export function combinedRoutineQuery(message: string): boolean {
  const n = normalize(message).trim();
  return new RegExp("^(?:(?:me (?:mostra|mostre|diz|diga)|quais (?:sao )?|como (?:esta|estao))\\s*)?(?:(?:meus? )?treinos? e (?:minha |meus )?(?:agenda|compromissos)|(?:minha |meus )?(?:agenda|compromissos) e (?:meus? )?treinos?)(?: (?:de |para )?" + SHORT_DATE + ")?[?.!]*$").test(n);
}
