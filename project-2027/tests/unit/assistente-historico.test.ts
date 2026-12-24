import { describe, expect, it } from "vitest";
import { onlyNumbers } from "@/lib/ai/history-ask";
import { firstSuggestions } from "@/lib/ai/labels";
import { findPastSpan, stepBack } from "@/lib/ai/past-span";
import { nextQuestions } from "@/lib/ai/suggestions";
import { readThread } from "@/lib/ai/thread";
import type { ChatTurn } from "@/lib/ai/types";
import { NEW_THREAD, understand, type Ask, type Thread } from "@/lib/ai/understand";
import { plainWords } from "@/lib/ai/words";

/** Perguntas sobre os treinos já feitos: o período, o exercício e o que se quer saber. Quarta-feira. */
const TODAY = "2026-12-23";
const user = (content: string): ChatTurn => ({ role: "user", content });
const reply = (content = "…"): ChatTurn => ({ role: "assistant", content });
const after = (...turns: ChatTurn[]): Thread => readThread(turns, TODAY);
const ask = (text: string, thread: Thread = NEW_THREAD): Ask => understand(text, TODAY, thread);

describe("períodos que já passaram", () => {
  const spans: Array<[string, string | null, string, string]> = [
    ["quantos treinos fiz nesta semana", "2026-12-21", TODAY, "nesta semana"],
    ["e semana passada", "2026-12-14", "2026-12-20", "na semana passada"],
    ["neste mês", "2026-12-01", TODAY, "neste mês"],
    ["no mês passado", "2026-11-01", "2026-11-30", "no mês passado"],
    ["no mês retrasado", "2026-10-01", "2026-10-31", "no mês retrasado"],
    ["este ano", "2026-01-01", TODAY, "neste ano"],
    ["ano passado", "2025-01-01", "2025-12-31", "no ano passado"],
    ["em 2025", "2025-01-01", "2025-12-31", "em 2025"],
    ["em outubro", "2026-10-01", "2026-10-31", "em outubro"],
    ["em janeiro de 2025", "2025-01-01", "2025-01-31", "em janeiro de 2025"],
    ["em dezembro", "2026-12-01", TODAY, "neste mês"],
    ["nos últimos 30 dias", "2026-11-24", TODAY, "nos últimos 30 dias"],
    ["nas últimas duas semanas", "2026-12-10", TODAY, "nas últimas 2 semanas"],
    ["nos últimos 3 meses", "2026-09-24", TODAY, "nos últimos 3 meses"],
    ["em 6 meses", "2026-06-24", TODAY, "nos últimos 6 meses"],
    ["desde outubro", "2026-10-01", TODAY, "desde outubro"],
    ["de setembro para cá", "2026-09-01", TODAY, "desde setembro"],
    ["desde 05/11", "2026-11-05", TODAY, "desde 05/11"],
    ["desde que comecei a treinar", null, TODAY, "desde o começo"],
    ["ontem", "2026-12-22", "2026-12-22", "ontem"],
  ];
  it.each(spans)("%s", (text, start, end, name) => {
    expect(findPastSpan(plainWords(text), TODAY).span).toMatchObject({ start, end, text: name });
  });

  it("compara com os mesmos dias do período anterior enquanto este não acaba", () => {
    expect(findPastSpan("esse mes", TODAY).span?.before).toEqual({ start: "2026-11-01", end: "2026-11-23", text: "nos mesmos dias do mês passado" });
    expect(findPastSpan("esse mes", "2026-03-31").span?.before).toMatchObject({ start: "2026-02-01", end: "2026-02-28" });
    expect(findPastSpan("esse ano", "2028-02-29").span?.before).toMatchObject({ start: "2027-01-01", end: "2027-02-28" });
    expect(findPastSpan("mes passado", TODAY).span?.before).toMatchObject({ start: "2026-10-01", end: "2026-10-31", text: "em outubro" });
  });

  it("não inventa período futuro nem data que não existe", () => {
    for (const text of ["semana que vem", "mes que vem", "em 2031", "desde 45/13", "amanha"]) expect(findPastSpan(text, TODAY).span, text).toBeNull();
    // Em janeiro, "em outubro" é o do ano que passou.
    expect(findPastSpan("em outubro", "2027-01-10").span).toMatchObject({ start: "2026-10-01", text: "em outubro de 2026" });
  });

  it("volta um período igual a cada “e no anterior?”", () => {
    const month = findPastSpan("esse mes", TODAY).span;
    const one = stepBack(month, TODAY);
    expect(one).toMatchObject({ start: "2026-11-01", text: "no mês passado" });
    expect(stepBack(one, TODAY)).toMatchObject({ start: "2026-10-01", text: "em outubro" });
    expect(stepBack(findPastSpan("desde o comeco", TODAY).span, TODAY)).toBeNull();
  });
});

const NOV = expect.objectContaining({ start: "2026-11-01", end: "2026-11-30" });

describe("perguntas sobre os treinos já feitos", () => {
  const phrases: Array<[string, Partial<Ask>]> = [
    ["evoluí no supino?", { do: "evolucao-exercicio", exercise: "supino", span: null, sure: true }],
    ["Minha evolução: Supino reto com barra", { do: "evolucao-exercicio", exercise: "Supino reto com barra", span: null, sure: true }],
    ["quanto eu pegava no agachamento em novembro?", { do: "evolucao-exercicio", exercise: "agachamento", span: NOV }],
    ["to estagnado na remada", { do: "evolucao-exercicio", exercise: "remada" }],
    ["onde eu mais evoluí?", { do: "desempenho", focus: "subiu", group: null }],
    ["em qual exercício eu to parado", { do: "desempenho", focus: "parado" }],
    ["piorei em alguma coisa?", { do: "desempenho", focus: "caiu" }],
    ["minhas cargas estão subindo?", { do: "desempenho", focus: null }],
    ["quantos treinos fiz este ano?", { do: "numeros", of: "treinos" }],
    ["quanto peso levantei esse mês", { do: "numeros", of: "volume" }],
    ["quantas horas treinei em novembro", { do: "numeros", of: "tempo", span: NOV }],
    ["quais exercícios eu mais faço", { do: "numeros", of: "exercicios" }],
    ["em que mês eu treinei mais?", { do: "numeros", of: "treinos", byMonth: true }],
    ["quantos treinos fiz essa semana", { do: "semana", focus: "treinos" }],
    ["qual músculo eu mais treino?", { do: "musculos", group: null, focus: "mais" }],
    ["o que estou deixando de treinar?", { do: "musculos", focus: "menos" }],
    ["tô treinando pouca perna?", { do: "musculos", group: "pernas" }],
    ["há quanto tempo não treino costas?", { do: "ultima-vez", group: "costas", exercise: null }],
    ["quando fiz leg press pela última vez", { do: "ultima-vez", exercise: "leg press" }],
    ["há quantos dias eu não vou na academia", { do: "ultima-vez", exercise: null, group: null }],
    ["quanto eu coloco de peso no supino", { do: "carga", exercise: "supino" }],
    ["compara meu último treino com o anterior", { do: "comparar-treinos" }],
    ["mostra meus últimos 3 treinos", { do: "treinos-feitos", count: 3 }],
    ["quais treinos fiz em novembro", { do: "treinos-feitos", span: NOV }],
    ["quais são meus recordes?", { do: "recordes", span: null }],
    ["que dia eu mais treino?", { do: "dias-preferidos", of: "dia" }],
    ["que horas eu costumo treinar?", { do: "dias-preferidos", of: "horario" }],
  ];
  it.each(phrases)("%s", (text, expected) => {
    expect(ask(text)).toMatchObject(expected);
  });

  it("não confunde com comida, sono, dor, pedidos de ficha nem conselhos", () => {
    const history = ["evolucao-exercicio", "desempenho", "numeros", "musculos", "ultima-vez", "comparar-treinos", "treinos-feitos", "recordes", "dias-preferidos"];
    const others = [
      "quantas calorias comi essa semana",
      "melhorei meu sono?",
      "quanto de água bebi ontem",
      "meu ombro dói quando faço supino",
      "monta um treino de perna",
      "quantas vezes devo treinar por semana?",
      "como faço para aumentar a carga no supino?",
      "qual meu treino de hoje",
      "quantas séries faltam no treino de hoje",
      "como faço agachamento",
      "quantas metas eu bati",
      "não vou na academia hoje",
      "quando não vou treinar, o que faço?",
    ];
    for (const text of others) expect(history, text).not.toContain(ask(text).do);
  });

  it("acompanha a conversa: muda só o período, o exercício ou o músculo", () => {
    const bench = after(user("evoluí no supino?"), reply("**Supino reto com barra** · desde 15/10\n\nVocê evoluiu **10%**."));
    expect(ask("e nos últimos 30 dias?", bench)).toMatchObject({ do: "evolucao-exercicio", exercise: "Supino reto com barra", span: expect.objectContaining({ start: "2026-11-24" }) });
    expect(ask("e no agachamento?", bench)).toMatchObject({ do: "evolucao-exercicio", exercise: "agachamento" });
    expect(ask("como faz?", bench)).toMatchObject({ do: "exercicio", name: "Supino reto com barra", focus: "como" });
    const month = after(user("quantos treinos fiz esse mês?"), reply());
    expect(ask("e no passado?", month)).toMatchObject({ do: "numeros", of: "treinos", span: NOV });
    expect(ask("quantas horas foram?", month)).toMatchObject({ do: "numeros", of: "tempo", span: expect.objectContaining({ text: "neste mês" }) });
    expect(ask("e peito?", after(user("treino pouca perna?"), reply()))).toMatchObject({ do: "musculos", group: "peito" });
    expect(ask("e o que menos treino?", after(user("qual músculo eu mais treino?"), reply()))).toMatchObject({ do: "musculos", group: null, focus: "menos" });
    const ranking = after(user("onde eu mais evoluí?"), reply("**Onde a sua marca mais subiu:**\n\n1. **Remada baixa na polia** · +12% · …\n2. **Leg press 45°** · +9% · …"));
    expect(ask("como faz o primeiro?", ranking)).toMatchObject({ do: "exercicio", name: "Remada baixa na polia" });
    expect(ask("evoluí no segundo?", ranking)).toMatchObject({ do: "evolucao-exercicio", exercise: "Leg press 45°" });
  });

  it("um nome que a biblioteca não tem pode ser um exercício criado pela pessoa", () => {
    expect(ask("evoluí no pulley triângulo?")).toMatchObject({ do: "evolucao-exercicio", exercise: "pulley triangulo", sure: false, or: expect.anything() });
    // Nas perguntas prontas, o nome é o que está na tela, mesmo com palavras de outros assuntos.
    expect(ask("Minha evolução: Agachamento do domingo")).toMatchObject({ do: "evolucao-exercicio", exercise: "Agachamento do domingo", sure: true });
  });
});

describe("com a IA externa ligada", () => {
  const here = (text: string, thread?: Thread) => onlyNumbers(ask(text, thread), plainWords(text));
  it("o app responde sozinho às perguntas de números, sem enviar nada para fora", () => {
    for (const text of ["evoluí no supino?", "quantos treinos fiz este ano?", "onde eu mais evoluí?", "quais são meus recordes?", "há quanto tempo não treino perna?"]) expect(here(text), text).toBe(true);
  });
  it("motivos, conselhos e outros assuntos continuam com a IA", () => {
    for (const text of ["por que parei de evoluir no supino?", "tô estagnado no supino, o que eu faço?", "evoluí no supino? me dá uma dica", "treinei 14 vezes esse mês, tá bom?", "evoluí no pulley triângulo?", "o que posso comer agora?"]) {
      expect(here(text), text).toBe(false);
    }
  });
});

describe("sugestões de próximo passo", () => {
  const ranking = reply("**Onde a sua marca mais subiu:**\n\n1. **Remada baixa na polia** · +12% · …\n2. **Leg press 45°** · +9% · …");
  const threads: Array<[string, Thread]> = [
    ["um exercício", after(user("evoluí no supino?"), reply("**Supino reto com barra** · desde 15/10"))],
    ["carga", after(user("quanto peguei no supino?"), reply())],
    ["onde evoluí", after(user("onde eu mais evoluí?"), ranking)],
    ["onde parei", after(user("onde estou parado?"), ranking)],
    ["treinos do mês", after(user("quantos treinos fiz esse mês?"), reply())],
    ["treinos do ano", after(user("quantos treinos fiz esse ano?"), reply())],
    ["exercícios mais feitos", after(user("quais exercícios eu mais faço?"), ranking)],
    ["músculos", after(user("qual músculo eu mais treino?"), reply())],
    ["músculos esquecidos", after(user("o que estou deixando de treinar?"), reply())],
    ["última vez", after(user("há quanto tempo não treino perna?"), reply())],
    ["última vez num exercício", after(user("quando fiz supino pela última vez?"), reply())],
    ["comparação", after(user("compara meu último treino com o anterior"), reply())],
    ["lista", after(user("mostra meus últimos 3 treinos"), reply())],
    ["recordes", after(user("quais são meus recordes?"), reply())],
    ["dia", after(user("que dia eu mais treino?"), reply())],
    ["horário", after(user("que horas eu costumo treinar?"), reply())],
    ["último treino", after(user("como foi meu último treino?"), reply())],
    ["evolução", after(user("como está minha evolução?"), reply())],
  ];
  it.each(threads)("%s: cada sugestão é entendida no contexto", (_name, thread) => {
    const chips = nextQuestions(thread);
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.length).toBeLessThanOrEqual(3);
    for (const chip of chips) {
      const next = understand(chip, TODAY, thread);
      expect(["nao-sei", "social", "fora-da-lista"], chip).not.toContain(next.do);
      expect(next, `“${chip}” repete a pergunta`).not.toEqual(thread.last);
    }
  });

  it("o exercício mais feito entra nas primeiras perguntas e é entendido", () => {
    expect(firstSuggestions(null).some((s) => s.text.startsWith("Minha evolução:"))).toBe(false);
    const texts = firstSuggestions("Tríceps na polia").map((s) => s.text);
    expect(texts).toContain("Minha evolução: Tríceps na polia");
    expect(ask("Minha evolução: Tríceps na polia")).toMatchObject({ do: "evolucao-exercicio", sure: true });
    for (const text of texts) expect(["nao-sei", "social"], text).not.toContain(ask(text).do);
  });
});
