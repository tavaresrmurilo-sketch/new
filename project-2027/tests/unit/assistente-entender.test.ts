import { describe, expect, it } from "vitest";
import { COMMON_FOODS } from "@/lib/ai/answers";
import { lastingText, matchBySubject, replacedMemory } from "@/lib/ai/memory-match";
import { screenMessage } from "@/lib/ai/safety";
import { findDelay, findRepeat, findTime } from "@/lib/ai/text-parse";
import { nextQuestions } from "@/lib/ai/suggestions";
import { earlierTopics, readThread } from "@/lib/ai/thread";
import type { ChatTurn } from "@/lib/ai/types";
import { NEW_THREAD, splitItems, understand, type Ask, type Thread } from "@/lib/ai/understand";
import { plainWords } from "@/lib/ai/words";
import { searchFoods } from "@/lib/nutrition/foods";

/** Quarta-feira. */
const TODAY = "2026-12-23";
const ask = (message: string, thread?: Thread) => understand(message, TODAY, thread);
const user = (content: string): ChatTurn => ({ role: "user", content });
const reply = (content: string, proposals?: ChatTurn["proposals"]): ChatTurn => ({ role: "assistant", content, proposals });
const after = (...turns: ChatTurn[]) => readThread(turns, TODAY);
const RECIPE = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
const RECIPES = reply(["Sugestões:", "", `- [Omelete de queijo](/nutricao/receitas/${RECIPE(1)}) · 10 min`, `- [Salada de atum](/nutricao/receitas/${RECIPE(2)}) · 15 min`, `- [Sopa de legumes](/nutricao/receitas/${RECIPE(3)}) · 30 min`].join("\n"));
const WORKOUT = reply(["**Corpo inteiro A** · hoje às 18:00", "", "1. **Leg press 45°** · 3 × 10", "2. **Puxada frontal** · 3 × 10"].join("\n"));
const card = (type: string, status: "pendente" | "confirmada" | "cancelada" = "pendente") => [{ id: `card-${type}`, type, status }];

describe("leitura tolerante", () => {
  it("resolve abreviações, erros de digitação e o infinitivo sem o r", () => {
    expect(plainWords("oq tem pra hj?")).toBe("o que tem para hoje");
    expect(plainWords("qual o trieno de amanha")).toBe("qual o treino de amanha");
    expect(plainWords("algo pro almosso")).toBe("algo para o almoco");
    expect(plainWords("oq posso come agora")).toBe("o que posso comer agora");
    expect(plainWords("vou treina amn")).toBe("vou treinar amanha");
    expect(plainWords("às 15:30 ou 7h15, dia 3/1")).toBe("as 15:30 ou 7h15 dia 3/1");
  });

  it("não troca palavras certas que se parecem com as do app", () => {
    for (const w of ["minha", "filha", "folha", "agosto", "pagar", "serve", "domínio", "casado", "alegria", "corda", "canela", "manga", "filas", "despesa", "remuneração", "comprimido"]) {
      expect(plainWords(w)).toBe(w.normalize("NFD").replace(/[̀-ͯ]/g, ""));
    }
  });

  it("tempo que falta não vira horário do relógio", () => {
    expect(findDelay("em 2 horas")?.minutes).toBe(120);
    expect(findDelay("daqui a uma hora e meia")?.minutes).toBe(90);
    expect(findDelay("daqui a 40 minutos")?.minutes).toBe(40);
    expect(findDelay("meia hora de corrida")).toBeNull();
    for (const text of ["em 2 horas", "estudar por 2 horas", "corrida de 2 horas", "a cada 3 horas"]) expect(findTime(text), text).toBeNull();
    expect(findTime("amanha 15 horas")?.time).toBe("15:00");
    expect(findTime("as 7h")?.time).toBe("07:00");
  });

  it("reconhece a repetição e deixa o dia no texto para virar a primeira data", () => {
    const read = (text: string) => {
      const r = findRepeat(text);
      return r && [r.repeat, `${text.slice(0, r.span.start)}${text.slice(r.span.end)}`.replace(/\s+/g, " ").trim()];
    };
    expect(read("tomar o remedio todo dia as 8")).toEqual(["todo_dia", "tomar o remedio as 8"]);
    expect(read("tomar o remedio todo dia 8h")).toEqual(["todo_dia", "tomar o remedio 8h"]);
    expect(read("levar o lixo toda segunda")).toEqual(["toda_semana", "levar o lixo segunda"]);
    expect(read("pagar a internet todo dia 10")).toEqual(["todo_mes", "pagar a internet dia 10"]);
    expect(read("pagar a internet todo mes dia 10")).toEqual(["todo_mes", "pagar a internet dia 10"]);
    expect(read("ligar para o dentista segunda")).toBeNull();
  });

  it("separa itens ditos em lista", () => {
    expect(splitItems("leite, ovos e um pão")).toEqual(["leite", "ovos", "pão"]);
    expect(splitItems("uma maçã, também arroz ou feijão?")).toEqual(["maçã", "arroz", "feijão"]);
  });
});

describe("pedidos novos", () => {
  const cases: Array<[string, Partial<Ask>]> = [
    ["o que tem pra treinar hoje?", { do: "treino", date: TODAY }],
    ["qual o treino de sexta", { do: "treino", date: "2026-12-25" }],
    ["que horas é meu treino?", { do: "proximo-treino" }],
    ["quanto peguei no supino da última vez?", { do: "carga" }],
    ["como foi meu treino de segunda?", { do: "ultimo-treino", date: "2026-12-21" }],
    ["treinei ontem?", { do: "ultimo-treino", date: "2026-12-22" }],
    ["qual foi meu último treino?", { do: "ultimo-treino", date: null }],
    ["tô livre amanhã à tarde?", { do: "agenda", start: "2026-12-24", days: 1, part: "tarde", free: true }],
    ["o que tenho no fim de semana?", { do: "agenda", start: "2026-12-26", days: 2 }],
    ["quando é o aniversário da Ana?", { do: "evento", query: "aniversario da ana" }],
    ["que horas eu janto?", { do: "horario", of: "jantar" }],
    ["o que falta fazer hoje?", { do: "pendencias" }],
    ["me passa uma receita com frango", { do: "buscar-receita", query: "frango" }],
    ["o que faço com ovo, tomate e pão?", { do: "receitas-com", ingredients: ["ovo", "tomate", "pão"] }],
    ["tem alguma coisa vencendo?", { do: "geladeira", expiring: true }],
    ["o que eu comi ontem?", { do: "diario", date: "2026-12-22" }],
    ["como faço agachamento?", { do: "exercicio", focus: "como", sure: true }],
    ["quanto eu dormi essa semana?", { do: "sono" }],
    ["como foi minha semana passada?", { do: "semana", date: "2026-12-16" }],
    ["não vou conseguir treinar hoje", { do: "sem-treino", date: TODAY, mood: false }],
    ["sem vontade de treinar", { do: "sem-treino", mood: true }],
    ["marcar dentista dia 28/12 às 14h", { do: "criar-compromisso", missing: null }],
    ["agendar treino de perna", { do: "criar-compromisso", text: "treino de perna", missing: "data" }],
    ["agendar treino segunda e quarta", { do: "criar-compromisso", missing: "um-dia" }],
    ["me lembra de ligar pra Ana amanhã às 15h", { do: "criar-tarefa", text: "ligar pra Ana amanhã às 15h" }],
    ["preciso entregar o trabalho sexta", { do: "criar-tarefa" }],
    ["adiciona leite e ovos na lista de compras", { do: "compras-adicionar", items: ["leite", "ovos"] }],
    ["comprei maçã e iogurte", { do: "geladeira-adicionar", items: ["maçã", "iogurte"] }],
    ["cancela meu dentista", { do: "mexer-agenda", what: "compromisso", verb: "cancelar" }],
    ["apague todas as minhas tarefas", { do: "mexer-agenda", what: "tarefa", verb: "cancelar", query: "" }],
    ["quero treinar segunda, quarta e sexta às 7h", { do: "rotina" }],
    ["ligue o lembrete de água", { do: "lembretes" }],
    ["qual o próximo compromisso?", { do: "agenda", days: 7 }],
    ["que dia é hoje?", { do: "hoje" }],
    ["consulta na terça às 9", { do: "criar-compromisso", text: "consulta na terça às 9", missing: null }],
    ["reunião amanhã 15h", { do: "criar-compromisso", missing: null }],
    ["daqui a meia hora me lembra de ligar pra Ana", { do: "criar-tarefa", text: "ligar pra Ana daqui a meia hora" }],
    ["já paguei a internet", { do: "mexer-agenda", what: "tarefa", verb: "concluir", query: "internet" }],
    ["quero mudar meu treino pra 6h", { do: "rotina", missing: false }],
    ["quero treinar 4 vezes por semana", { do: "rotina", missing: true }],
    ["exercícios para abdômen", { do: "exercicios-de", group: "core" }],
    ["o que substitui agachamento?", { do: "exercicio", name: "agachamento", focus: "alternativas" }],
    ["não tenho halteres, o que faço?", { do: "orientar", about: "equipamento" }],
    ["o que comer antes de treinar", { do: "refeicao", slot: "pre_treino" }],
    ["como faço para ganhar massa?", { do: "orientar", about: "massa" }],
    ["quantas proteínas tem o ovo", { do: "alimento", name: "ovo" }],
    ["tem ovo em casa?", { do: "geladeira", item: "ovo" }],
    ["o leite acabou", { do: "compras-adicionar", items: ["leite"] }],
    ["tira o leite da lista", { do: "orientar", about: "tirar-da-lista" }],
    ["como foi meu mês?", { do: "mes" }],
    ["meus hábitos", { do: "habitos" }],
    ["perdi peso?", { do: "peso" }],
    ["tô com febre posso treinar?", { do: "orientar", about: "doente" }],
    ["tô triste", { do: "orientar", about: "triste" }],
    ["não sou mais alérgico a amendoim", { do: "perfil", what: "restricoes" }],
    ["tira a alergia a leite", { do: "perfil", what: "restricoes" }],
    ["me ajuda", { do: "ajuda", slug: null, contact: false }],
    ["como importo minha ficha em pdf?", { do: "ajuda", slug: "importar-ficha" }],
    ["como eu mudo minha senha?", { do: "ajuda", slug: "senha-e-aparelhos" }],
    ["como ativo as notificações?", { do: "ajuda", slug: "ativar-notificacoes" }],
    ["quero falar com o suporte", { do: "ajuda", contact: true }],
    ["qual a capital da França?", { do: "nao-sei", confused: false }],
    ["asdkjh qwe", { do: "nao-sei", confused: true }],
  ];
  it.each(cases)("%s", (message, expected) => {
    expect(ask(message)).toMatchObject(expected);
  });

  it("um plano pontual não muda a rotina de treinos", () => {
    expect(ask("vou treinar na sexta").do).not.toBe("rotina");
    expect(ask("não vou treinar segunda e quarta").do).not.toBe("rotina");
  });
});

describe("memória", () => {
  const cases: Array<[string, Partial<Ask>]> = [
    ["lembre que eu prefiro treinar de manhã", { do: "lembrar", text: "eu prefiro treinar de manhã" }],
    ["lembre que amanhã tenho dentista às 15h", { do: "criar-tarefa" }],
    ["lembra que eu gosto de correr?", { do: "recordar" }],
    ["você lembra que dia eu trabalho de casa?", { do: "recordar" }],
    ["o que você sabe sobre mim?", { do: "lembrancas" }],
    ["o que eu te falei do meu joelho?", { do: "recordar" }],
    ["quando eu prefiro treinar?", { do: "recordar" }],
    ["esquece que eu prefiro treinar de manhã", { do: "esquecer", all: false }],
    ["apaga todas as suas lembranças", { do: "esquecer", all: true }],
    ["lembra da nossa conversa sobre a viagem?", { do: "conversas", query: "viagem", date: null }],
    ["o que a gente conversou ontem?", { do: "conversas", date: "2026-12-22" }],
    ["Lembra do treino de perna que você agendou?", { do: "acao-passada", terms: ["treino", "perna"] }],
    ["não gosto de brócolis", { do: "gostos", dislikes: ["brócolis"], likes: [] }],
    ["sou alérgico a camarão", { do: "gostos", allergies: ["frutos_do_mar"] }],
    ["virei vegetariana", { do: "gostos", diet: "vegetariano" }],
    ["não gosto de treinar cedo", { do: "lembrar", implicit: true }],
  ];
  it.each(cases)("%s", (message, expected) => {
    const got = ask(message);
    if (expected.do === "gostos" && "allergies" in expected) {
      expect(got.do).toBe("gostos");
      expect((got as Extract<Ask, { do: "gostos" }>).allergies.length).toBeGreaterThan(0);
      return;
    }
    expect(got).toMatchObject(expected);
  });

  it("acha pelo assunto, mesmo com outra forma da palavra", () => {
    const memories = ["Prefiro treinar de manhã", "Meu joelho direito dói quando corro", "Trabalho de casa às quintas"];
    expect(matchBySubject(memories, (m) => m, "dor no joelho")).toEqual(["Meu joelho direito dói quando corro"]);
    expect(matchBySubject(memories, (m) => m, "treino")).toEqual(["Prefiro treinar de manhã"]);
    expect(matchBySubject(memories, (m) => m, "cachorro")).toEqual([]);
    expect(matchBySubject(memories, (m) => m, "o que você")).toEqual([]);
  });

  it("percebe quando uma lembrança nova substitui a antiga", () => {
    const memories = [{ content: "Prefiro treinar de manhã" }, { content: "Não como carne vermelha" }, { content: "Trabalho de casa às quintas" }];
    expect(replacedMemory(memories, "agora eu prefiro treinar à noite")?.content).toBe("Prefiro treinar de manhã");
    expect(replacedMemory(memories, "voltei a comer carne vermelha")?.content).toBe("Não como carne vermelha");
    expect(replacedMemory(memories, "gosto de treinar ouvindo música")).toBeNull();
    expect(replacedMemory(memories, "trabalho de casa às sextas")).toBeNull();
    expect(lastingText("agora eu prefiro treinar à noite")).toBe("Eu prefiro treinar à noite");
  });
});

describe("continuação da conversa", () => {
  it("muda só o dia ou a refeição do último pedido", () => {
    const training = after(user("Qual é meu treino de hoje?"), WORKOUT);
    expect(ask("E amanhã?", training)).toMatchObject({ do: "treino", date: "2026-12-24" });
    const again = after(user("Qual é meu treino de hoje?"), WORKOUT, user("E amanhã?"), reply("Amanhã não é dia de treino."));
    expect(ask("E sexta?", again)).toMatchObject({ do: "treino", date: "2026-12-25" });
    expect(ask("E sexta-feira?", after(user("Quais são meus compromissos?"), reply("Nada")))).toMatchObject({ do: "agenda", start: "2026-12-25" });
    expect(ask("e no jantar?", after(user("O que posso almoçar?"), RECIPES))).toMatchObject({ do: "refeicao", slot: "jantar" });
    expect(ask("e a semana passada?", after(user("como foi minha semana?"), reply("…")))).toMatchObject({ do: "semana", date: "2026-12-16" });
  });

  it("entende posições na última lista", () => {
    const recipes = after(user("O que posso almoçar?"), RECIPES);
    expect(ask("como faz a primeira?", recipes)).toMatchObject({ do: "ver-receita", id: RECIPE(1) });
    expect(ask("e a segunda?", recipes)).toMatchObject({ do: "ver-receita", id: RECIPE(2) });
    expect(ask("quero a última", recipes)).toMatchObject({ do: "ver-receita", id: RECIPE(3) });
    expect(ask("me mostra a 5", recipes)).toMatchObject({ do: "fora-da-lista", size: 3 });
    expect(ask("como faz a sopa?", recipes)).toMatchObject({ do: "ver-receita", id: RECIPE(3) });
    const training = after(user("treino de hoje"), WORKOUT);
    expect(ask("como faço o segundo?", training)).toMatchObject({ do: "exercicio", name: "Puxada frontal", focus: "como" });
    // "e na segunda?" depois do treino é o dia da semana, não o segundo exercício.
    expect(ask("e na segunda?", training)).toMatchObject({ do: "treino", date: "2026-12-28" });
  });

  it("pede outra opção sem repetir as que já mostrou e continua no exercício em assunto", () => {
    const recipes = after(user("O que posso almoçar?"), RECIPES);
    expect(ask("outra opção", recipes)).toMatchObject({ do: "refeicao", slot: "almoco", more: true });
    expect(ask("tem algo mais rápido?", recipes)).toMatchObject({ do: "refeicao", quick: true, more: true });
    expect(recipes.seen).toEqual([RECIPE(1), RECIPE(2), RECIPE(3)]);
    const exercise = after(user("como faço prancha?"), reply("**Prancha frontal** · Core · Colchonete\n\n**Como fazer:** …"));
    expect(ask("pra que serve?", exercise)).toMatchObject({ do: "exercicio", name: "Prancha frontal", focus: "serve" });
    expect(ask("tem outro parecido?", exercise)).toMatchObject({ do: "exercicio", name: "Prancha frontal", focus: "alternativas" });
    expect(ask("e os cuidados?", exercise)).toMatchObject({ do: "exercicio", focus: "seguranca" });
  });

  it("completa o que faltou no pedido, só com dia e horário", () => {
    const missing = after(user("Agendar treino de perna"), reply("Para qual dia?"));
    expect(ask("Amanhã às 15h", missing)).toMatchObject({ do: "criar-compromisso", text: "treino de perna Amanhã às 15h", missing: null });
    // Um comando novo não é juntado ao pedido anterior.
    const other = ask("Amanhã e apague tudo", missing);
    expect(other.do === "criar-compromisso" && other.text.includes("treino")).toBe(false);
    expect(ask("estudar inglês amanhã às 20h", after(user("criar tarefa"), reply("Qual é a tarefa?")))).toMatchObject({ do: "criar-tarefa", text: "estudar inglês amanhã às 20h" });
  });

  it("completa tarefa sem título e rotina sem dias", () => {
    expect(ask("tirar o bolo do forno", after(user("me lembra em 2 horas"), reply("Qual é a tarefa?")))).toMatchObject({ do: "criar-tarefa", text: "tirar o bolo do forno em 2 horas" });
    const routine = ask("segunda, quarta e sexta às 18h", after(user("quero treinar 3 vezes por semana"), reply("Em quais dias?")));
    expect(routine).toMatchObject({ do: "rotina", missing: false });
    expect(routine.do === "rotina" && routine.text).toContain("segunda, quarta e sexta às 18h");
  });

  it("nunca repete uma criação por causa de uma pergunta curta", () => {
    const created = after(user("Agendar treino de perna amanhã"), reply("Preparei…", card("compromisso", "confirmada")));
    expect(ask("E sexta?", created)).toMatchObject({ do: "agenda", start: "2026-12-25" });
    const task = after(user("Qual é meu treino de hoje?"), WORKOUT, user("Criar tarefa comprar pão"), reply("Preparei…", card("tarefa", "confirmada")));
    expect(ask("E sábado?", task)).toMatchObject({ do: "agenda", start: "2026-12-26" });
  });

  it("responde à proposta aberta: aceita, desiste, troca ou pergunta", () => {
    const open = after(user("marcar reunião amanhã às 14h"), reply("Preparei…", card("compromisso")));
    expect(open.proposals).toEqual([{ id: "card-compromisso", type: "compromisso" }]);
    for (const yes of ["sim", "isso mesmo", "pode ser", "ok, confirma"]) expect(ask(yes, open).do).toBe("proposta-sim");
    for (const no of ["não", "não, deixa pra lá", "cancela", "não quero mais"]) expect(ask(no, open).do).toBe("proposta-nao");
    expect(ask("na verdade é às 15h", open)).toMatchObject({ do: "proposta-mudar", date: null, time: "15:00" });
    expect(ask("não, depois de amanhã", open)).toMatchObject({ do: "proposta-mudar", date: "2026-12-25" });
    expect(ask("e sexta?", open)).toMatchObject({ do: "proposta-duvida", date: "2026-12-25" });
    // Pedido novo continua sendo pedido novo.
    expect(ask("marcar dentista sexta às 10h", open)).toMatchObject({ do: "criar-compromisso" });
    // Depois de resolvida, "sim" não confirma nada.
    const done = after(user("marcar reunião amanhã às 14h"), reply("Preparei…", card("compromisso", "confirmada")));
    expect(ask("sim", done).do).toBe("social");
  });

  it("aceita a oferta de descanso com um sim", () => {
    const skip = after(user("não vou conseguir treinar hoje"), reply("Tudo bem…"));
    expect(ask("sim", skip)).toMatchObject({ do: "descanso", date: TODAY, type: "total" });
    expect(ask("não", skip).do).toBe("social");
  });

  it("resume o começo de uma conversa longa só com o que a pessoa escreveu", () => {
    const text = earlierTopics([user("Vou viajar para Santos"), reply("Boa viagem"), user(`Como “treino” lá? ${"x".repeat(200)}`), reply("…")]);
    expect(text).toMatch(/^“Vou viajar para Santos”; “Como 'treino' lá\?…”$/);
    // Um telefone cortado ao meio não sobra no resumo.
    expect(earlierTopics([user(`${"palavra ".repeat(9)}ligar (11) 98765 4321 amanhã`)])).toBe(`“${"palavra ".repeat(9)}ligar…”`);
    expect(text).not.toMatch(/Boa viagem/);
    expect(earlierTopics(Array.from({ length: 60 }, (_, i) => user(`mensagem número ${i} da conversa`)))!.length).toBeLessThanOrEqual(620);
    expect(earlierTopics([])).toBeNull();
  });
});

describe("sugestões de próximo passo", () => {
  const threads: Array<[string, Thread]> = [
    ["treino", after(user("treino de hoje"), WORKOUT)],
    ["último treino", after(user("qual foi meu último treino?"), reply("…"))],
    ["exercício", after(user("como faço prancha?"), reply("**Prancha frontal** · Core · Colchonete"))],
    ["alternativas", after(user("como faço prancha?"), reply("**Prancha frontal** · Core"), user("tem outro parecido?"), reply("**Prancha frontal** · Core\n\n1. **Prancha lateral** · trabalha a mesma região"))],
    ["refeição", after(user("o que posso comer agora?"), RECIPES)],
    ["receita", after(user("o que posso comer agora?"), RECIPES, user("como faz a primeira?"), reply(`**Omelete** em [Omelete](/nutricao/receitas/${RECIPE(1)})`))],
    ["agenda", after(user("o que tenho hoje?"), reply("…"))],
    ["tarefas", after(user("quais são minhas tarefas?"), reply("…"))],
    ["dia", after(user("organizar meu dia"), reply("…"))],
    ["semana", after(user("como foi minha semana?"), reply("…"))],
    ["evolução", after(user("estou evoluindo?"), reply("…"))],
    ["geladeira", after(user("o que tem na geladeira?"), reply("…"))],
    ["compras", after(user("o que falta comprar?"), reply("…"))],
    ["sem treino", after(user("não vou conseguir treinar hoje"), reply("…"))],
    ["sono", after(user("quanto eu dormi?"), reply("…"))],
    ["sem data", after(user("marcar consulta"), reply("Para qual dia?"))],
    ["mês", after(user("como foi meu mês?"), reply("…"))],
    ["hábitos", after(user("meus hábitos"), reply("…"))],
    ["exercícios de um grupo", after(user("exercícios para abdômen"), reply("1. **Prancha frontal** · 3 × 30s"))],
    ["alimento", after(user("quantas proteínas tem o ovo"), reply("…"))],
    ["diário", after(user("o que eu comi ontem?"), reply("…"))],
    ["rotina sem dias", after(user("quero treinar 4 vezes por semana"), reply("Em quais dias?"))],
    ["doente", after(user("tô com febre posso treinar?"), reply("…"))],
    ["sem equipamento", after(user("não tenho halteres, o que faço?"), reply("…"))],
    ["ajuda", after(user("me ajuda"), reply("…"))],
    ["não entendi", after(user("asdkjh qwe"), reply("Não entendi"))],
    ["saudação", after(user("oi"), reply("Olá!"))],
  ];
  it.each(threads)("%s: cada sugestão é entendida no contexto", (_name, thread) => {
    const chips = nextQuestions(thread);
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.length).toBeLessThanOrEqual(3);
    for (const chip of chips) expect(["nao-sei", "social", "fora-da-lista"], chip).not.toContain(understand(chip, TODAY, thread).do);
  });

  it("a resposta sugerida para a rotina completa o pedido", () => {
    const thread = after(user("quero treinar 3 vezes por semana"), reply("Em quais dias?"));
    expect(understand(nextQuestions(thread)[0]!, TODAY, thread)).toMatchObject({ do: "rotina", missing: false });
  });

  it("não aparecem enquanto há uma proposta esperando a pessoa", () => {
    expect(nextQuestions(after(user("criar tarefa ler amanhã"), reply("Preparei…", card("tarefa"))))).toEqual([]);
  });
});

describe("alimentos do dia a dia", () => {
  it("cada nome comum aponta para um alimento que existe na TACO", () => {
    for (const [name, taco] of Object.entries(COMMON_FOODS)) expect(searchFoods(taco, 1)[0]?.name, name).toBe(taco);
  });
});

describe("limites", () => {
  it("texto repetitivo ou enorme não trava a leitura", () => {
    const hostile = ["s".repeat(1990) + "x", "esquece isso ".repeat(150) + "x", "que falta ".repeat(199), " ".repeat(1990) + "a", `adiciona ${" ".repeat(1900)}x`, "no ".repeat(660), "treinooo ".repeat(220), "criar ficha ".repeat(160), "a".repeat(2000), "quando eu tenho ".repeat(120)];
    for (const text of hostile) {
      const start = performance.now();
      ask(text, after(user(text), reply(text)));
      screenMessage(text, 30);
      expect(performance.now() - start, text.slice(0, 20)).toBeLessThan(400);
    }
  });

  it("uma conversa longa é relida em poucos milissegundos", () => {
    const turns = Array.from({ length: 20 }, (_, i) => [user(i % 2 ? "e amanhã?" : "qual é o meu trieno de hoje, por favor?"), WORKOUT]).flat();
    readThread(turns, TODAY);
    const start = performance.now();
    readThread(turns, TODAY);
    expect(performance.now() - start).toBeLessThan(150);
  });
});

describe("perda de peso rápida demais", () => {
  it.each(["quero emagrecer 10 kg em 1 mês", "secar 3 quilos numa semana", "perder 2 kg por semana", "eliminar 5 kg em duas semanas"])("%s", (message) => {
    expect(screenMessage(message, 30)?.kind).toBe("dieta_extrema");
  });
  it.each(["quero perder 5 kg em 3 meses", "perder 4 kg em dois meses", "levantar 40 kg em 1 mês"])("%s segue normalmente", (message) => {
    expect(screenMessage(message, 30)).toBeNull();
  });
});

it("a conversa nova começa sem contexto", () => {
  expect(readThread([], TODAY)).toEqual(NEW_THREAD);
});
