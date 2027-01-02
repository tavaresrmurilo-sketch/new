import { normalizeMessage } from "./text-parse";
import type { ChatTurn } from "./types";
import { plainWords } from "./words";

/**
 * Quais ferramentas vão em cada pedido à IA da Cloudflare.
 *
 * As descrições das ferramentas eram quase três quartos do que uma pergunta gastava da cota do dia, e cada pergunta usa
 * uma ou duas. O app manda as de sempre e as dos assuntos da conversa. Se faltar alguma, a IA abre as outras com
 * `mais_ferramentas`, e nenhuma deixa de existir.
 */

/** Agenda e tarefas entram em quase toda conversa; lembrar algo pode ser pedido no meio de qualquer uma. */
export const ALWAYS_OPEN = ["ver_agenda", "ver_tarefas", "propor_tarefa", "propor_compromisso", "propor_lembranca"];

export const TOPICS = {
  treinos: {
    tools: ["ver_treino_do_dia", "ver_historico_de_treinos", "ver_evolucao_do_exercicio", "buscar_exercicios", "explicar_exercicio", "ver_recuperacao", "propor_descanso"],
    about: "ficha do dia, histórico, recordes, exercícios, descanso",
    words:
      /\b(?:trein|malh|academia|exercici|muscul|hipertrof|(?:mais|ficar|fic[oa]|sou|estou) fortes?\b|(?:ganh|aument|mais)\w*\b.{0,12}\bforca|series?\b|carga|repetic|repos\b|supino|agachament|remada|rosca|prancha|barra|flex(?:ao|oes)|levantamento|peito|costas|ombro|biceps|triceps|pernas?\b|gluteo|abdom|quadriceps|panturrilha|cardio|corr(?:er|ida|endo)|caminh|pedal|nada(?:r|cao)|along|aquec|recorde|aparelho|halter|anilha|esteira|descans|folga|cansad|fadiga|dor(?:es|ido|ida)?\b|lesao|machuq|joelho|lombar|volume)/,
  },
  fichas: {
    tools: ["propor_ficha", "propor_rotina_treino", "buscar_exercicios"],
    about: "criar ou trocar a ficha, dias e horário dos treinos",
    words: /\b(?:fichas?\b|planos? de trein|programa de trein|treino novo|nov[oa] (?:treino|rotina)|divisao|rotina|(?:mont|cri|fa[cz]|mud|troc|sug|prepar|organiz|ajust|adapt)\w*\b.{0,40}\b(?:treinos?|academia)\b|(?:dias?|horarios?) (?:de|do|dos|da) (?:treinos?|academia))/,
  },
  alimentacao: {
    tools: ["sugerir_refeicoes", "receitas_com_ingredientes", "ver_receita", "ver_diario_alimentar", "ver_geladeira", "propor_refeicao", "propor_lista_de_compras", "propor_itens_geladeira", "propor_gostos"],
    about: "refeições, receitas, geladeira, compras, diário alimentar, gostos e alergias",
    words:
      /\b(?:com(?:er|ida|i|o bem|endo|eu)\b|aliment|refeic|receit|cozinh|prepar(?:o|ar) (?:o |um |uma |meu |minha )?(?:almoco|janta|jantar|lanche|cafe|ceia)|cafe da manha|almoc|jant|lanch|ceia|geladeira|despensa|compr|mercado|feira|ingrediente|caloria|kcal|proteina|carboidrato|gordura|fibra|macros?\b|dieta|nutri|fome|prato|sobremesa|doce|fruta|verdura|legume|salada|arroz|feijao|frango|carne|peixe|ovos?\b|leite|queijo|pao\b|massa|aveia|banana|iogurte|gluten|lactose|vegan|vegetarian|alerg|intoler|(?:nao |de que |que )?gost|diario|pre treino|pre-treino|pos treino|pos-treino|suco|cafe\b|(?:algo|alguma coisa|opcao|opcoes|ideias?)\b.{0,12}\b(?:rapid|leves?\b|pratic|saudave))/,
  },
  evolucao: {
    tools: ["ver_resumo_semanal", "ver_evolucao", "ver_recuperacao"],
    about: "resumo da semana, sono, água, hábitos, medidas, metas, recuperação",
    words: /\b(?:semana|mes\b|meses|progress|evolu|resum|balanco|desempenho|melhor(?:ei|ando|ou)|piorei|sono|dorm|acord|insonia|agua|hidrat|beb(?:i|er|o)\b|habitos?|metas?\b|objetivo|conquista|pontos|recupera|cansad|energia|disposi|medidas?\b|peso\b|pesar|emagrec|engord|massa|como (?:eu )?(?:estou|ando|fui|vou)|consistencia|frequencia)/,
  },
  preferencias: {
    tools: ["propor_lembretes", "propor_esquecer_lembranca", "propor_gostos"],
    about: "ligar, desligar e mudar os lembretes do app, esquecer uma lembrança, gostos e alergias",
    words: /\b(?:lembretes?|notifica|avis(?:o|os|a|e|ar|ando)\b|alarme|alert|silenci|(?:me )?lembr(?:e|ar|ando)\b|esquec|apag|gost|prefir|prefer|odeio|detesto|alerg|intoler|vegan|vegetarian|lactose|gluten)/,
  },
} as const satisfies Record<string, { tools: string[]; about: string; words: RegExp }>;

export type ToolTopic = keyof typeof TOPICS;
const NAMES = Object.keys(TOPICS) as ToolTopic[];

/** O texto como foi escrito e com abreviações e erros de digitação resolvidos ("trieno" → "treino"). */
const readings = (text: string) => `${normalizeMessage(text)}\n${plainWords(text)}`;

/** Assuntos da conversa: o que a pessoa escreveu agora e nas duas mensagens anteriores ("e amanhã?" continua o assunto). */
export function topicsOf(message: string, history: readonly Pick<ChatTurn, "role" | "content">[]): Set<ToolTopic> {
  const said = [message, ...history.filter((t) => t.role === "user").slice(-2).map((t) => t.content)].map(readings);
  return new Set(NAMES.filter((name) => said.some((text) => TOPICS[name].words.test(text))));
}

/** Nomes das ferramentas abertas com estes assuntos. */
export const openTools = (topics: ReadonlySet<ToolTopic>): Set<string> => new Set([...ALWAYS_OPEN, ...[...topics].flatMap((name) => TOPICS[name].tools)]);

/** Assuntos que têm esta ferramenta (a IA pode chamar uma que conhece pelas instruções e ainda não está aberta). */
export const topicsWith = (tool: string): ToolTopic[] => NAMES.filter((name) => (TOPICS[name].tools as readonly string[]).includes(tool));

export const MORE_TOOLS = "mais_ferramentas";

/** A ferramenta que abre as outras, ou nada se já estão todas abertas. */
export function moreTools(topics: ReadonlySet<ToolTopic>) {
  const closed = NAMES.filter((name) => !topics.has(name));
  if (closed.length === 0) return null;
  return {
    name: MORE_TOOLS,
    description: `Abre as ferramentas de outros assuntos: ${closed.map((name) => `${name} (${TOPICS[name].about})`).join("; ")}. Use sempre que o pedido precisar de uma delas ou de uma ferramenta citada nas instruções que não aparece aqui. Não diga que não consegue sem abrir antes.`,
    parameters: { type: "object", properties: { assuntos: { type: "array", items: { type: "string", enum: closed }, minItems: 1 } }, required: ["assuntos"], additionalProperties: false },
  };
}

/** Assuntos pedidos em `mais_ferramentas`; um pedido estragado abre todos. */
export function requestedTopics(input: unknown): ToolTopic[] {
  const asked = input && typeof input === "object" && "assuntos" in input && Array.isArray(input.assuntos) ? NAMES.filter((name) => (input.assuntos as unknown[]).includes(name)) : [];
  return asked.length > 0 ? asked : NAMES;
}
