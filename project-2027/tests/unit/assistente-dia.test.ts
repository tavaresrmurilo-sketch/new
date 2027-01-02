import { describe, expect, it } from "vitest";
import { datesNote, saidAboutDay, wrongDay } from "@/lib/ai/said-day";

/** Sábado, 2 de janeiro de 2027. */
const TODAY = "2027-01-02";

describe("dia da semana pedido à IA", () => {
  it.each([
    ["Marque dentista na terça que vem às 15h", "2027-01-06", "2027-01-05"],
    ["marca uma reunião quinta às 10h", "2027-01-08", "2027-01-07"],
    ["Aula de violão no sábado que vem", "2027-01-10", "2027-01-09"],
    ["estudar segunda, quarta e sexta", "2027-01-05", "2027-01-04"],
  ])("%s: %s está errado, a data é %s", (said, proposed, right) => {
    const answer = wrongDay(said, proposed, TODAY);
    expect(answer).toContain(`a próxima é ${right}`);
    expect(wrongDay(said, right, TODAY)).toBeNull();
  });

  it.each([
    ["Marque dentista na terça, dia 12, às 15h", "2027-01-12"],
    ["Marque dentista no dia 6", "2027-01-06"],
    ["Faltei na terça. Marque um treino extra amanhã", "2027-01-03"],
    ["Prefiro a segunda opção", "2027-01-06"],
    ["Pode ser a quinta série que você sugeriu", "2027-01-06"],
    ["Organize a minha semana", "2027-01-06"],
    ["Terça da outra semana", "2027-01-12"],
  ])("%s: nada a corrigir", (said, proposed) => {
    expect(wrongDay(said, proposed, TODAY)).toBeNull();
  });

  it("as datas vão junto da pergunta: a próxima e a última de cada dia citado, também na virada do mês", () => {
    expect(datesNote("Marque dentista na terça que vem às 15h", TODAY)).toContain("terça-feira: próxima data 2027-01-05, última data 2026-12-29.");
    expect(datesNote("O que tenho segunda e sexta?", "2027-01-29")).toContain("segunda-feira: próxima data 2027-02-01, última data 2027-01-25; sexta-feira: hoje 2027-01-29, próxima data 2027-02-05, última data 2027-01-22.");
    expect(datesNote("Reunião na terça da outra semana", TODAY)).toContain("próxima data 2027-01-05, depois 2027-01-12,");
    for (const other of ["Qual é meu treino de hoje?", "Quero treinar todos os dias", "Prefiro a segunda opção", "Marque dentista no dia 6"]) expect(datesNote(other, TODAY)).toBe("");
  });

  it("a resposta sem dia vale pelo pedido anterior da pessoa, e não pelo que a IA escreveu", () => {
    const history = [
      { role: "user" as const, content: "Marque dentista na terça" },
      { role: "assistant" as const, content: "Na quarta você já tem treino. Que horas é o dentista?" },
    ];
    expect(saidAboutDay("às 15h", history, TODAY)).toBe("Marque dentista na terça");
    expect(saidAboutDay("melhor na quinta", history, TODAY)).toBe("melhor na quinta");
    expect(saidAboutDay("amanhã mesmo", history, TODAY)).toBe("amanhã mesmo");
    expect(saidAboutDay("prefiro a segunda opção", history, TODAY)).toBe("Marque dentista na terça");
    expect(saidAboutDay("oi", [], TODAY)).toBe("oi");
  });
});
