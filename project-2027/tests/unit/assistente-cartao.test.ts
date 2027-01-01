import { describe, expect, it } from "vitest";
import { findDuration, normalizeMessage } from "@/lib/ai/text-parse";
import { readyToCreate, understand, type Ask } from "@/lib/ai/understand";

/** Pedidos de criar tarefa e compromisso: o cartão de confirmação precisa sair do próprio pedido. Quinta-feira. */
const TODAY = "2026-12-31";
const ask = (text: string) => understand(text, TODAY);

const event = (text: string, missing: string | null = null) => ({ do: "criar-compromisso", text, missing }) as Partial<Ask>;
const task = (text: string) => ({ do: "criar-tarefa", text }) as Partial<Ask>;

describe("o verbo de criar em qualquer forma", () => {
  it.each<[string, Partial<Ask>]>([
    ["marque dentista amanhã às 15h", event("dentista amanhã às 15h")],
    ["marca dentista amanhã às 15h", event("dentista amanhã às 15h")],
    ["marque uma consulta com o cardiologista dia 15 às 9h", event("consulta com o cardiologista dia 15 às 9h")],
    ["marque na agenda reunião com o Paulo segunda às 14h", event("reunião com o Paulo segunda às 14h")],
    ["coloque na agenda reunião com o Paulo segunda às 14h", event("reunião com o Paulo segunda às 14h")],
    ["coloque dentista na agenda para amanhã às 10h", event("dentista para amanhã às 10h")],
    ["adicione dentista na minha agenda amanhã às 10h", event("dentista amanhã às 10h")],
    ["insira dentista dia 5 às 14h", event("dentista dia 5 às 14h")],
    ["programe uma reunião com a equipe sexta às 9h", event("reunião com a equipe sexta às 9h")],
    ["pode marcar para mim dentista na quinta que vem às 11h?", event("dentista na quinta que vem às 11h?")],
    ["eu quero marcar uma reunião na terça às 9h", event("reunião na terça às 9h")],
    ["marque dentista", event("dentista", "data")],
    ["coloque um lembrete para tomar vitamina todo dia às 8h", task("tomar vitamina todo dia às 8h")],
    ["crie um lembrete para pagar a luz dia 10", task("pagar a luz dia 10")],
    ["faça uma tarefa: lavar a louça hoje às 21h", task("lavar a louça hoje às 21h")],
    ["crie uma tarefa para finalizar o relatório amanhã", task("finalizar o relatório amanhã")],
  ])("%s", (text, expected) => expect(ask(text)).toMatchObject(expected));

  it("uma ação depois do verbo é tarefa; com começo e fim, compromisso", () => {
    expect(ask("adicione comprar leite amanhã às 18h")).toMatchObject(task("comprar leite amanhã às 18h"));
    expect(ask("adicione tomar remédio às 22h")).toMatchObject(task("tomar remédio às 22h"));
    expect(ask("coloque estudar matemática amanhã das 14h às 16h")).toMatchObject(event("estudar matemática amanhã das 14h às 16h"));
    expect(ask("crie jantar com a Ana sábado às 20h")).toMatchObject(event("jantar com a Ana sábado às 20h"));
  });

  it("não confunde com marcar como feita, cancelar, mudar, compras, descanso, lembrete do app nem despertador", () => {
    expect(ask("marque a tarefa comprar pão como concluída")).toMatchObject({ do: "mexer-agenda", what: "tarefa", verb: "concluir" });
    expect(ask("desmarque o dentista de amanhã")).toMatchObject({ do: "mexer-agenda", verb: "cancelar", query: "dentista" });
    expect(ask("remarque a consulta para sexta às 10h")).toMatchObject({ do: "mexer-agenda", verb: "mudar", query: "consulta" });
    expect(ask("coloque ovos na lista de compras")).toMatchObject({ do: "compras-adicionar", items: ["ovos"] });
    expect(ask("adicione comprar leite")).toMatchObject({ do: "compras-adicionar", items: ["leite"] });
    expect(ask("coloque um dia de descanso amanhã")).toMatchObject({ do: "descanso", date: "2027-01-01" });
    expect(ask("crie um lembrete de água")).toMatchObject({ do: "lembretes" });
    expect(ask("coloque meu despertador para 6h")).toMatchObject({ do: "orientar", about: "despertador" });
    expect(ask("crie três tarefas para amanhã")).toMatchObject(task(""));
  });
});

describe("mais de uma coisa na mesma frase", () => {
  it("dois pedidos viram dois cartões, e cada dia citado também", () => {
    expect(ask("marque dentista amanhã às 15h e me lembre de levar os exames hoje às 20h")).toEqual({
      do: "criar-varios",
      asks: [event("dentista amanhã às 15h"), task("levar os exames hoje às 20h")],
    });
    expect(ask("marque inglês segunda e quarta às 19h")).toEqual({ do: "criar-varios", asks: [event("inglês segunda às 19h"), event("inglês quarta às 19h")] });
    expect(ask("me lembre de estudar segunda, quarta e sexta às 20h")).toMatchObject({ asks: [task("estudar segunda às 20h"), task("estudar quarta às 20h"), task("estudar sexta às 20h")] });
  });

  it("a outra pergunta é respondida à parte; palavras parecidas continuam no título", () => {
    expect(ask("crie a tarefa estudar inglês amanhã às 10h e me diga o que posso comer agora")).toEqual({ ...task("estudar inglês amanhã às 10h"), more: "me diga o que posso comer agora" });
    expect(ask("crie uma tarefa e me diga o que posso comer agora")).toMatchObject(task(""));
    expect(ask("anote comprar tinta e marca texto amanhã")).toEqual(task("comprar tinta e marca texto amanhã"));
  });
});

describe("com a IA externa ligada, o que o app resolve sozinho", () => {
  it.each([
    "marque dentista amanhã às 15h",
    "crie a tarefa beber água amanhã às 10h",
    "adicione reunião com o Paulo segunda às 14h",
    "você pode criar uma tarefa para estudar inglês hoje às 20h?",
    "me lembre de pagar a conta de luz dia 10",
    "marque inglês toda terça às 19h",
    "marque dentista amanhã às 15h e me lembre de levar os exames hoje às 20h",
  ])("%s", (text) => expect(readyToCreate(ask(text), text, TODAY)).toBe(true));

  it.each([
    "marque dentista",
    "crie uma tarefa",
    "crie três tarefas para amanhã",
    "crie uma tarefa para cada exercício do treino de amanhã",
    "crie uma tarefa com isso que você sugeriu para amanhã",
    "marque academia de segunda a sexta às 7h",
    "marque dentista amanhã às 15h, tenho algo nesse horário?",
    "crie a tarefa estudar amanhã às 10h e me diga o que posso comer agora",
    "anote para amanhã às 10h: ligar para a academia. Meu e-mail é pessoa@exemplo.com.",
    "qual é meu treino de hoje?",
  ])("fica com a IA: %s", (text) => expect(readyToCreate(ask(text), text, TODAY)).toBe(false));
});

it("quanto dura o compromisso", () => {
  const minutes = (text: string) => findDuration(normalizeMessage(text))?.minutes ?? null;
  expect(minutes("reunião amanhã às 15h por 30 minutos")).toBe(30);
  expect(minutes("aula sexta às 10h com duração de 1 hora e meia")).toBe(90);
  expect(minutes("reunião de meia hora amanhã às 9h")).toBe(30);
  expect(minutes("reunião amanhã às 15h")).toBeNull();
  expect(minutes("reunião de 2 h da tarde")).toBeNull();
});
