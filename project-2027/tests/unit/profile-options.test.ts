import { describe, expect, it } from "vitest";
import {
  ageGroupOf,
  ageOn,
  birthDateProblem,
  defaultHydrationGoal,
  goalsForAge,
  isMinorOrUnknown,
  placePhrase,
  sanitizeGoals,
  sleepRange,
  starterHabits,
  workoutNoun,
} from "@/lib/profile-options";

describe("idade e faixa etária", () => {
  it("calcula a idade considerando se o aniversário já passou", () => {
    expect(ageOn("2010-12-12", "2026-12-11")).toBe(15);
    expect(ageOn("2010-12-11", "2026-12-11")).toBe(16);
    expect(ageOn("2008-02-29", "2026-02-28")).toBe(17);
    expect(ageOn(null, "2026-12-11")).toBeNull();
    expect(ageOn("2030-01-01", "2026-12-11")).toBeNull();
  });

  it("classifica adolescente, adulto e 65+; idade desconhecida usa as regras de menor", () => {
    expect(ageGroupOf(13)).toBe("adolescente");
    expect(ageGroupOf(17)).toBe("adolescente");
    expect(ageGroupOf(18)).toBe("adulto");
    expect(ageGroupOf(64)).toBe("adulto");
    expect(ageGroupOf(65)).toBe("idoso");
    expect(ageGroupOf(null)).toBeNull();
    expect(isMinorOrUnknown(null)).toBe(true);
    expect(isMinorOrUnknown(17)).toBe(true);
    expect(isMinorOrUnknown(18)).toBe(false);
  });

  it("valida a data de nascimento do cadastro (mínimo de 13 anos)", () => {
    expect(birthDateProblem("2013-12-11", "2026-12-11")).toBeNull();
    expect(birthDateProblem("2013-12-12", "2026-12-11")).toMatch(/a partir de 13 anos/);
    expect(birthDateProblem("2027-01-01", "2026-12-11")).toMatch(/futuro/);
    expect(birthDateProblem("1880-01-01", "2026-12-11")).toMatch(/Confira o ano/);
    expect(birthDateProblem("2010-02-30", "2026-12-11")).toMatch(/válida/);
  });

  it("referências de sono e água por faixa etária", () => {
    expect(sleepRange("adolescente")).toMatchObject({ min: 8, max: 10 });
    expect(sleepRange("adulto")).toMatchObject({ min: 7, max: 9 });
    expect(sleepRange("idoso")).toMatchObject({ min: 7, max: 8 });
    expect(sleepRange(null)).toMatchObject({ min: 7, max: 9 });
    expect(defaultHydrationGoal("adolescente")).toBe(2000);
    expect(defaultHydrationGoal("adulto")).toBe(2500);
  });
});

describe("objetivos adequados à idade", () => {
  it("menores (e idade desconhecida) não veem nem guardam meta de perda de peso", () => {
    expect(goalsForAge(15).some((g) => g.value === "perder_peso")).toBe(false);
    expect(goalsForAge(null).some((g) => g.value === "perder_peso")).toBe(false);
    expect(goalsForAge(30).some((g) => g.value === "perder_peso")).toBe(true);
    expect(sanitizeGoals(["perder_peso", "saude_geral"], 16)).toEqual(["saude_geral"]);
    expect(sanitizeGoals(["perder_peso", "saude_geral"], 30)).toEqual(["perder_peso", "saude_geral"]);
  });

  it("descarta valores inválidos, repetidos e passa de no máximo 3", () => {
    expect(sanitizeGoals(["sono", "sono", "x", "energia", "estresse", "mobilidade"], 30)).toEqual(["sono", "energia", "estresse"]);
  });

  it("hábitos iniciais: base + um por objetivo, sem repetir, no máximo 5", () => {
    const names = starterHabits(["alimentacao", "perder_peso", "sono"]).map((h) => h.name);
    expect(names).toEqual(["Beber água ao longo do dia", "Dormir no horário", "Frutas e verduras todos os dias", "Sem telas 30 minutos antes de dormir"]);
    expect(starterHabits([]).map((h) => h.name)).toContain("Alongar 10 minutos");
    expect(starterHabits(["saude_geral", "condicionamento", "ganhar_massa", "energia", "sono"])).toHaveLength(5);
  });
});

describe("local de treino", () => {
  it("nome do treino e frase conforme o local", () => {
    expect(workoutNoun("academia").title).toBe("Academia");
    expect(workoutNoun("casa").title).toBe("Treino em casa");
    expect(workoutNoun("ar_livre").title).toBe("Treino ao ar livre");
    expect(workoutNoun("misto").title).toBe("Treino");
    expect(placePhrase("casa")).toBe("em casa");
    expect(placePhrase("misto")).toBe("na academia e em casa");
    expect(placePhrase("academia")).toBe("na academia");
  });
});
