import { APP_NAME } from "@/lib/brand";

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
  // "lembra da nossa conversa sobre a viagem?" procura nas conversas, não nas ações.
  if (/\bconvers\w+\b/.test(m[1])) return null;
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

/** Respostas sociais breves; uma saudação seguida de pedido continua no fluxo normal. */
export function localSocialReply(message: string): string | null {
  const n = normalize(message).trim().replace(/[.!?]+$/, "").trim();
  if (/^(?:oi|ola|e ai|bom dia|boa tarde|boa noite|tudo bem|oi tudo bem|ola tudo bem)$/.test(n)) {
    const greeting = /^(bom dia|boa tarde|boa noite)$/.test(n) ? message.trim().replace(/[.!?]+$/, "") : "Olá";
    return greeting + "! Posso te ajudar a organizar o dia, consultar os treinos ou lembrar de algo que você salvou. O que vamos fazer?";
  }
  if (/^(?:(?:muito |mto |mt )?(?:obrigad[oa]|brigad[oa]|obg|valeu|vlw)(?: (?:demais|viu|mesmo|pela ajuda|por tudo|ai))?|show|beleza)$/.test(n)) return "Por nada! Se precisar, posso consultar suas tarefas, sua agenda ou seus treinos.";
  if (/^(?:(?:tchau|valeu|obrigad[oa]|obg|vlw)[ ,]*)?(?:tchau|ate logo|ate mais|ate amanha|ate depois|bom descanso|fui)$/.test(n)) return "Até mais! Quando voltar, podemos continuar falando sobre sua rotina.";
  if (/^(?:quem e voce|o que voce consegue fazer|o que voce faz|voce e uma ia|como voce funciona)$/.test(n)) {
    return `Sou o assistente do ${APP_NAME}. Neste modo, uso regras e os dados do app, sem recorrer a um modelo de IA externo. Posso consultar agenda, tarefas e treinos, recuperar lembranças que você confirmou e preparar ações para sua aprovação. Não sei tudo e não invento respostas.`;
  }
  if (/^(?:voce e (?:o |a |um |uma )?(?:robo|humano|humana|pessoa|gente|maquina|real|chat ?gpt|gpt|gemini|claude|alexa|siri|bot)(?: de verdade)?|quem (?:te )?(?:criou|fez|programou)(?: voce)?|com quem (?:eu )?(?:estou|to) falando|qual (?:e )?(?:o )?seu nome)$/.test(n)) {
    return `Sou o assistente do ${APP_NAME}: um programa do próprio app, não uma pessoa. Eu consulto o que você registrou aqui e preparo ações para você confirmar.`;
  }
  if (/^(?:(?:voce|vc|isso|esse app|o app) (?:e|foi) (?:(?:muito|bem|tao|super|mt|mto) )?(?:legal|bom|boa|otim[oa]|incrivel|demais|top|show|inteligente|fof[oa]|util|perfeit[oa])|gostei(?: muito| bastante| demais)?|adorei|amei|muito bom|muito boa|boa|top|que (?:legal|bom|otimo)|(?:k{2,}|(?:ha){2,}h?|(?:rs)+) (?:boa|legal|show|top|adorei))$/.test(n)) return "Que bom! O que você quer ver agora?";
  if (/^(?:k{2,}|(?:ha){2,}h?|(?:rs){1,}|he(?:he)+)$/.test(n)) return "Que bom! O que você quer ver agora?";
  return null;
}

const SHORT_DATE = "(?:hoje|amanha|depois de amanha|segunda(?:-feira)?|terca(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|sabado|domingo)";

/** Consultas compostas explícitas, somente leitura, sem misturar com comandos de escrita. */
export function combinedRoutineQuery(message: string): boolean {
  const n = normalize(message).trim();
  return new RegExp("^(?:(?:me (?:mostra|mostre|diz|diga)|quais (?:sao )?|como (?:esta|estao))\\s*)?(?:(?:meus? )?treinos? e (?:minha |meus )?(?:agenda|compromissos)|(?:minha |meus )?(?:agenda|compromissos) e (?:meus? )?treinos?)(?: (?:de |para )?" + SHORT_DATE + ")?[?.!]*$").test(n);
}
