import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

const { ALWAYS_OPEN, MORE_TOOLS, moreTools, openTools, requestedTopics, TOPICS, topicsOf, topicsWith } = await import("@/lib/ai/tool-choice");
const { ASSISTANT_TOOLS, toolJsonSchema } = await import("@/lib/ai/tools");
const { SYSTEM_PROMPT } = await import("@/lib/ai/prompt");
const { fairShare, SAVE_FROM, SHARE_FROM } = await import("@/lib/ai/quota-math");
const { quotaMessage } = await import("@/lib/ai/quota");
const { plainLookup, understand } = await import("@/lib/ai/understand");
const { readThread } = await import("@/lib/ai/thread");

const TODAY = "2027-01-12";
type Topic = keyof typeof TOPICS;
const names = Object.keys(TOPICS) as Topic[];
const user = (content: string) => ({ role: "user" as const, content });
const bot = (content: string) => ({ role: "assistant" as const, content });

/** Cada pergunta e a ferramenta que a IA precisa ter aberta para responder. */
const NEEDS: Array<[string, string]> = [
  ["O que eu tenho amanhã?", "ver_agenda"],
  ["Quais tarefas estão pendentes?", "ver_tarefas"],
  ["Como posso organizar meu dia?", "ver_agenda"],
  ["Guarde que eu trabalho à noite às quintas", "propor_lembranca"],
  ["Qual é meu treino de hoje?", "ver_treino_do_dia"],
  ["Como faço agachamento corretamente?", "explicar_exercicio"],
  ["Minha evolução: Supino reto com barra", "ver_evolucao_do_exercicio"],
  ["Quantas vezes malhei em dezembro?", "ver_historico_de_treinos"],
  ["Estou com dor no joelho, o que faço no lugar do agachamento?", "buscar_exercicios"],
  ["Posso folgar amanhã?", "propor_descanso"],
  ["Me ajuda a ficar mais forte?", "buscar_exercicios"],
  ["Quero ganhar força e músculo", "ver_historico_de_treinos"],
  ["qual o trieno de amanha", "ver_treino_do_dia"],
  ["algo pro almosso", "sugerir_refeicoes"],
  ["Estou muito cansado, treino hoje?", "ver_recuperacao"],
  ["Monte uma ficha de treino para mim", "propor_ficha"],
  ["Quero mudar meus treinos para segunda, quarta e sexta às 18h", "propor_rotina_treino"],
  ["Troca minha rotina para terça e quinta", "propor_rotina_treino"],
  ["O que posso comer agora?", "sugerir_refeicoes"],
  ["Tem alguma janta leve sem carne?", "sugerir_refeicoes"],
  ["Quero algo rápido e leve para agora, estou sem tempo", "sugerir_refeicoes"],
  ["O que dá para fazer com ovo, tomate e cebola?", "receitas_com_ingredientes"],
  ["O que tem na minha geladeira?", "ver_geladeira"],
  ["Comi proteína suficiente hoje?", "ver_diario_alimentar"],
  ["Coloque leite na lista de compras", "propor_lista_de_compras"],
  ["Planeje uma omelete para o jantar", "propor_refeicao"],
  ["Comprei banana e aveia", "propor_itens_geladeira"],
  ["Sou alérgica a camarão", "propor_gostos"],
  ["Não gosto de berinjela", "propor_gostos"],
  ["Virei vegetariano", "propor_gostos"],
  ["Como foi minha evolução nesta semana?", "ver_resumo_semanal"],
  ["Estou dormindo bem?", "ver_resumo_semanal"],
  ["Bebi quanta água hoje?", "ver_recuperacao"],
  ["Estou chegando perto da minha meta?", "ver_evolucao"],
  ["Desligue os lembretes de água", "propor_lembretes"],
  ["Pare de me avisar na hora do almoço", "propor_lembretes"],
  ["Esqueça que eu treino de manhã", "propor_esquecer_lembranca"],
];

describe("ferramentas que vão em cada pergunta", () => {
  it.each(NEEDS)("%s → %s", (message, tool) => {
    expect([...openTools(topicsOf(message, []))]).toContain(tool);
  });

  it("nenhuma ferramenta do app fica sem assunto, e nenhum nome está errado", () => {
    const grouped = new Set([...ALWAYS_OPEN, ...names.flatMap((n) => [...TOPICS[n].tools])]);
    expect([...grouped].sort()).toEqual(ASSISTANT_TOOLS.map((t) => t.name).sort());
  });

  it("toda ferramenta citada nas instruções pode ser aberta", () => {
    const cited = [...SYSTEM_PROMPT.matchAll(/\b(?:ver|propor|buscar|explicar|sugerir|receitas)_[a-z_]+/g)].map((m) => m[0]);
    expect(cited.length).toBeGreaterThan(5);
    for (const name of cited) expect(ALWAYS_OPEN.includes(name) || topicsWith(name).length > 0, name).toBe(true);
  });

  it("mensagens curtas seguem o assunto das anteriores; depois de duas, o assunto antigo sai", () => {
    const history = [user("Qual é meu treino de hoje?"), bot("Hoje é peito e tríceps.")];
    expect([...topicsOf("e amanhã?", history)]).toContain("treinos");
    const later = [...history, user("Certo"), bot("Combinado."), user("Obrigado"), bot("De nada!")];
    expect([...topicsOf("e amanhã?", later)]).toEqual([]);
    // O que a IA escreveu não conta: ela cita vários assuntos ao se oferecer para ajudar.
    expect([...topicsOf("oi", [user("oi"), bot("Posso ajudar com treinos, receitas e sono.")])]).toEqual([]);
  });

  it("sobra a ferramenta que abre as outras, só com os assuntos fechados; com tudo aberto ela some", () => {
    const more = moreTools(new Set<Topic>(["treinos"]))!;
    expect(more.name).toBe(MORE_TOOLS);
    expect(more.parameters.properties.assuntos.items.enum).toEqual(names.filter((n) => n !== "treinos"));
    for (const n of names.filter((x) => x !== "treinos")) expect(more.description).toContain(n);
    expect(moreTools(new Set(names))).toBeNull();
  });

  it("pedido de abrir assuntos: os que existem; estragado ou vazio abre todos", () => {
    expect(requestedTopics({ assuntos: ["alimentacao", "inventado"] })).toEqual(["alimentacao"]);
    for (const input of [undefined, null, {}, { assuntos: [] }, { assuntos: "treinos" }, { assuntos: ["inventado"] }]) expect(requestedTopics(input)).toEqual(names);
  });

  it("a maior parte das perguntas manda menos da metade das descrições", () => {
    const size = (open: Set<string>) =>
      JSON.stringify([...ASSISTANT_TOOLS.filter((t) => open.has(t.name)).map((t) => ({ name: t.name, description: t.description, parameters: toolJsonSchema(t) }))]).length;
    const all = size(new Set(ASSISTANT_TOOLS.map((t) => t.name)));
    const sizes = NEEDS.map(([message]) => size(openTools(topicsOf(message, []))) / all).sort((a, b) => a - b);
    expect(sizes[Math.floor(sizes.length / 2)]).toBeLessThan(0.5);
  });
});

describe("com a cota do dia pela metade, o app responde sozinho o que já sabe", () => {
  const plain = (message: string) => plainLookup(understand(message, TODAY, readThread([], TODAY)), message);

  it.each([
    "Qual é meu treino de hoje?",
    "O que eu tenho amanhã?",
    "Quais são meus compromissos?",
    "Quais tarefas eu tenho?",
    "Quanta água bebi hoje?",
    "O que tem na minha geladeira?",
    "Minha lista de compras",
    "O que posso comer agora?",
    "Como faço agachamento?",
    "Quantos dias faltam para o Natal?",
  ])("%s", (message) => {
    expect(plain(message)).toBe(true);
  });

  it.each([
    "Por que meu treino de hoje é tão longo?",
    "Devo treinar hoje mesmo cansado?",
    "Meu treino de hoje é bom para quem tem dor no joelho?",
    "Como posso organizar meu dia?",
    "Como foi minha evolução nesta semana?",
    "O que eu tenho amanhã e o que posso comer antes?",
    "Quanta água eu preciso beber?",
    "Qual o melhor horário para treinar?",
    "Me ajuda a montar um cardápio para a semana",
    "Qual a diferença entre carboidrato simples e complexo?",
    "Monte uma ficha de treino para mim",
  ])("fica com a IA: %s", (message) => {
    expect(plain(message)).toBe(false);
  });
});

describe("divisão do que resta da cota do dia", () => {
  it("cada pessoa fica com um terço do limite dela, e a divisão só começa depois da economia", () => {
    expect(fairShare(750)).toBe(250);
    expect(SAVE_FROM).toBeLessThan(SHARE_FROM);
    expect(SHARE_FROM).toBeLessThan(1);
  });

  it("o aviso explica o motivo e diz que o modo básico continua", () => {
    const text = quotaMessage("partilha", "America/Sao_Paulo");
    expect(text).toContain("fica para quem ainda usou pouco");
    expect(text).toContain("O modo básico continua funcionando");
    expect(text).toContain("21:00");
  });
});
