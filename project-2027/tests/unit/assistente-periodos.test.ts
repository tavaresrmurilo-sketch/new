import { describe, expect, it } from "vitest";
import { findPastSpan } from "@/lib/ai/past-span";
import { readThread } from "@/lib/ai/thread";
import type { ChatTurn } from "@/lib/ai/types";
import { NEW_THREAD, understand, type Ask, type Thread } from "@/lib/ai/understand";
import { plainWords } from "@/lib/ai/words";

/** O período, o dia e o assunto que a pessoa disse, e não o de hoje. Quarta-feira. */
const TODAY = "2026-12-23";
const ask = (text: string, thread: Thread = NEW_THREAD): Ask => understand(text, TODAY, thread);
const after = (...said: string[]): Thread => readThread(said.flatMap((content): ChatTurn[] => [{ role: "user", content }, { role: "assistant", content: "…" }]), TODAY);

describe("resumo do período que a pessoa disse", () => {
  const cases: Array<[string, string, string]> = [
    ["resumo do mês passado", "2026-11-01", "2026-11-30"],
    ["como foi o mês passado?", "2026-11-01", "2026-11-30"],
    ["resumo de novembro", "2026-11-01", "2026-11-30"],
    ["como foi outubro?", "2026-10-01", "2026-10-31"],
    ["como foi meu ano?", "2026-01-01", TODAY],
    ["resumo do ano", "2026-01-01", TODAY],
    ["retrospectiva do ano passado", "2025-01-01", "2025-12-31"],
    ["resumo deste ano", "2026-01-01", TODAY],
    ["resumo dos últimos 3 meses", "2026-09-24", TODAY],
    ["como foram os últimos 6 meses?", "2026-06-24", TODAY],
  ];
  it.each(cases)("%s", (text, start, end) => {
    expect(ask(text)).toMatchObject({ do: "mes", span: { start, end } });
  });

  it("o mês e a semana de hoje seguem como antes", () => {
    expect(ask("como foi meu mês?")).toEqual({ do: "mes" });
    expect(ask("resumo do mês")).toEqual({ do: "mes" });
    expect(ask("como foi minha semana?")).toMatchObject({ do: "semana", date: TODAY });
    expect(ask("resumo da semana passada")).toMatchObject({ do: "semana", date: "2026-12-16" });
    expect(ask("como foi a semana retrasada?")).toMatchObject({ do: "semana", date: "2026-12-13" });
  });

  it("continua a conversa em outro período", () => {
    expect(ask("e no mês passado?", after("como foi meu mês?"))).toMatchObject({ do: "mes", span: { start: "2026-11-01" } });
    expect(ask("e em outubro?", after("resumo de novembro"))).toMatchObject({ do: "mes", span: { start: "2026-10-01" } });
  });

  it("“melhor mês” é o de mais treinos, e não o relatório do mês de hoje", () => {
    for (const text of ["qual foi meu melhor mês?", "meu melhor mês do ano"]) expect(ask(text), text).toMatchObject({ do: "numeros", of: "treinos", byMonth: true });
  });
});

describe("no primeiro dia do período", () => {
  // "Este mês" e "este ano" começam e terminam hoje no dia 1º, e "esta semana" na segunda-feira: continuam sendo o período.
  const on = (today: string, text: string) => understand(text, today, NEW_THREAD);

  it.each([
    ["quantos treinos fiz esse ano?", { do: "numeros", of: "treinos", span: expect.objectContaining({ start: "2027-01-01", end: "2027-01-01", text: "neste ano" }) }],
    ["quantos treinos fiz esse mês?", { do: "numeros", of: "treinos", span: expect.objectContaining({ text: "neste mês" }) }],
    ["quantas séries fiz esse mês?", { do: "numeros", of: "series", span: expect.objectContaining({ text: "neste mês" }) }],
    ["quanto peso levantei este ano?", { do: "numeros", of: "volume", span: expect.objectContaining({ text: "neste ano" }) }],
    ["como foi meu ano?", { do: "mes", span: expect.objectContaining({ text: "neste ano" }) }],
    ["quais treinos desse mês?", { do: "treinos-feitos", span: expect.objectContaining({ text: "neste mês" }) }],
    ["quantos treinos fiz hoje?", { do: "ultimo-treino", date: "2027-01-01" }],
    ["quantas séries fiz ontem?", { do: "ultimo-treino", date: "2026-12-31" }],
  ])("1º de janeiro: %s", (text, expected) => {
    expect(on("2027-01-01", text)).toMatchObject(expected);
  });

  it("segunda-feira: as séries da semana, e não só as de hoje", () => {
    expect(on("2027-02-01", "quantas séries fiz essa semana?")).toMatchObject({ do: "numeros", of: "series", span: expect.objectContaining({ start: "2027-02-01", end: "2027-02-01", text: "nesta semana" }) });
    expect(on("2027-02-01", "quantos treinos fiz essa semana?")).toMatchObject({ do: "semana", date: "2027-02-01", focus: "treinos" });
  });
});

describe("dois meses", () => {
  it("de um mês ao outro é um período só", () => {
    const spans: Array<[string, string, string]> = [
      ["entre agosto e outubro", "2026-08-01", "2026-10-31"],
      ["de agosto a dezembro", "2026-08-01", TODAY],
      ["de novembro a fevereiro", "2025-11-01", "2026-02-28"],
      ["em outubro e novembro", "2026-10-01", "2026-11-30"],
    ];
    for (const [text, start, end] of spans) expect(findPastSpan(plainWords(text), TODAY).span, text).toMatchObject({ start, end });
  });

  it("num exercício, mostra a evolução de um ao outro", () => {
    for (const text of ["compare meu supino de agosto com o de dezembro", "evolução do supino entre agosto e dezembro", "compara o supino de dezembro com agosto"]) expect(ask(text), text).toMatchObject({ do: "evolucao-exercicio", span: { start: "2026-08-01", end: TODAY } });
  });

  it("sem exercício, compara um mês com o outro", () => {
    expect(ask("compare outubro com novembro")).toMatchObject({ do: "mes", span: { start: "2026-11-01", before: { start: "2026-10-01", end: "2026-10-31", text: "em outubro" } } });
    expect(ask("compara novembro com agosto")).toMatchObject({ do: "mes", span: { start: "2026-11-01", before: { start: "2026-08-01", text: "em agosto" } } });
    expect(ask("compare agosto com dezembro")).toMatchObject({ do: "mes", span: { start: "2026-12-01", before: { start: "2026-08-01", end: "2026-08-23", text: "nos mesmos dias de agosto" } } });
    expect(ask("compara este mês com o passado")).toEqual({ do: "mes" });
  });
});

describe("quando a pessoa pede orientação", () => {
  it("“quando devo…” não procura um compromisso", () => {
    expect(ask("quando devo descansar?")).toMatchObject({ do: "recuperacao" });
    expect(ask("quando preciso beber água?")).toMatchObject({ do: "agua" });
    expect(ask("quando devo comer?")).toMatchObject({ do: "refeicao" });
    expect(ask("quando é a consulta?")).toMatchObject({ do: "evento", query: "consulta" });
  });

  it("aumentar a carga: com o exercício, a ficha e as marcas; sem ele, a regra", () => {
    for (const text of ["quero aumentar a carga do supino, quanto coloco?", "posso aumentar o peso no supino?", "quando devo subir a carga no supino?"]) expect(ask(text), text).toMatchObject({ do: "carga" });
    for (const text of ["quando devo aumentar a carga?", "está na hora de subir a carga?", "qual a hora certa de aumentar o peso?"]) expect(ask(text), text).toMatchObject({ do: "orientar", about: "ajustar-carga" });
    // O que já aconteceu continua no histórico, e o peso do corpo não é carga.
    expect(ask("aumentei a carga no supino?")).toMatchObject({ do: "evolucao-exercicio" });
    expect(ask("quero aumentar meu peso")).not.toMatchObject({ about: "ajustar-carga" });
  });

  it("um exercício difícil leva às alternativas", () => {
    for (const text of ["não consigo fazer barra fixa, o que faço?", "barra fixa é difícil, tem outra opção?"]) expect(ask(text), text).toMatchObject({ do: "exercicio", focus: "alternativas" });
    expect(ask("não consigo dormir")).not.toMatchObject({ do: "exercicio" });
  });
});

describe("o dia e o músculo citados", () => {
  it("tarefas do dia e treino do músculo", () => {
    expect(ask("quais tarefas tenho amanhã?")).toEqual({ do: "tarefas", date: "2026-12-24" });
    expect(ask("minhas tarefas")).toEqual({ do: "tarefas" });
    expect(ask("quando treino pernas?")).toEqual({ do: "proximo-treino", group: "pernas" });
    expect(ask("que horas é meu treino?")).toEqual({ do: "proximo-treino" });
  });
});
