import { describe, expect, it } from "vitest";
import { findDate, findTime, normalizeMessage } from "@/lib/ai/text-parse";

const today = "2026-12-05"; // sábado
const date = (text: string) => findDate(normalizeMessage(text), today)?.date ?? null;
const time = (text: string) => findTime(normalizeMessage(text))?.time ?? null;

describe("datas em mensagens", () => {
  it("hoje, amanhã e depois de amanhã", () => {
    expect(date("criar tarefa hoje")).toBe("2026-12-05");
    expect(date("lembrar amanhã de levar a toalha")).toBe("2026-12-06");
    expect(date("marcar depois de amanhã")).toBe("2026-12-07");
  });

  it("dia da semana (próxima ocorrência)", () => {
    expect(date("consulta na sexta-feira")).toBe("2026-12-11");
    expect(date("treino de segunda")).toBe("2026-12-07");
    expect(date("sábado")).toBe("2026-12-05");
  });

  it("datas numéricas (passado vira o próximo ano)", () => {
    expect(date("dia 18/12")).toBe("2026-12-18");
    expect(date("competição 20/01")).toBe("2027-01-20");
    expect(date("em 10/03/2027")).toBe("2027-03-10");
    expect(date("31/02")).toBeNull();
  });

  it("'dia N' usa este mês ou o próximo", () => {
    expect(date("no dia 20")).toBe("2026-12-20");
    expect(date("no dia 3")).toBe("2027-01-03");
  });
});

describe("horários em mensagens", () => {
  it("formatos comuns", () => {
    expect(time("às 15h")).toBe("15:00");
    expect(time("as 7:30")).toBe("07:30");
    expect(time("15h30")).toBe("15:30");
    expect(time("ao meio-dia")).toBe("12:00");
    expect(time("às 25h")).toBeNull();
  });

  it("normalização preserva o tamanho do texto (para recortar o título)", () => {
    const original = "Lembrar de revisão às 15h amanhã";
    expect(normalizeMessage(original)).toHaveLength(original.length);
  });
});
