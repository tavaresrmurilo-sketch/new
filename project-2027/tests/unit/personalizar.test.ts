import { describe, expect, it } from "vitest";
import { FIRST_STEPS_DAYS, wantsFirstSteps } from "@/lib/first-steps";
import { summarizeAnswers, type WizardAnswers } from "@/lib/onboarding-summary";

/** Resumo do passo a passo "Personalizar" e quando os primeiros passos aparecem na tela Hoje. */

const EMPTY: WizardAnswers = {
  goals: [],
  experienceLevel: "iniciante",
  trainingPlace: "academia",
  activities: [],
  limitations: "",
  gymDays: [],
  gymTime: "18:00",
  gymDurationMin: "50",
  wakeTime: "07:00",
  sleepTime: "23:00",
  dietaryPattern: "onivoro",
  allergies: [],
  dislikes: "",
  likes: "",
};

const text = (answers: Partial<WizardAnswers>) => Object.fromEntries(summarizeAnswers({ ...EMPTY, ...answers }).map((l) => [l.label, l.text]));

describe("resumo das respostas", () => {
  it("sem nenhuma escolha, diz o que acontece em vez de deixar em branco", () => {
    expect(text({})).toEqual({
      Objetivos: "Nenhum por enquanto",
      Atividade: "Academia, nível iniciante",
      Treinos: "Sem dias marcados: o app não lembra de treinar",
      Sono: "Dormir às 23:00 e acordar às 07:00",
      Alimentação: "Onívoro",
    });
  });

  it("com escolhas: nomes por extenso, dias começando na segunda e listas curtas", () => {
    const s = text({
      goals: ["saude_geral", "sono"],
      experienceLevel: "avancado",
      trainingPlace: "casa",
      limitations: "dor no joelho",
      gymDays: ["0", "5", "1"],
      gymTime: "06:30",
      gymDurationMin: "45",
      dietaryPattern: "vegetariano",
      allergies: ["amendoim"],
      dislikes: "Beterraba, Quiabo, Cebola, Jiló, Azeitona",
      likes: "Frango",
    });
    expect(s.Objetivos).toBe("Saúde e bem-estar e Dormir melhor");
    expect(s.Atividade).toBe("Em casa, nível avançado · com cuidados anotados");
    expect(s.Treinos).toBe("seg, sex e dom, às 06:30 · 45 min");
    expect(s.Alimentação).toBe("Vegetariano · alergia: amendoim · sem beterraba, quiabo, cebola e mais 2 · prefere frango");
    // A limitação de saúde nunca é repetida na tela: só o aviso de que foi anotada.
    expect(JSON.stringify(s)).not.toContain("joelho");
  });

  it("cada linha leva à etapa certa", () => {
    expect(summarizeAnswers(EMPTY).map((l) => [l.label, l.step])).toEqual([
      ["Objetivos", 0],
      ["Atividade", 1],
      ["Treinos", 2],
      ["Sono", 2],
      ["Alimentação", 3],
    ]);
  });
});

describe("primeiros passos na tela Hoje", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  const daysAgo = (n: number) => new Date(now - n * 86_400_000);

  it("só para quem está chegando, e só até a pessoa ocultar", () => {
    expect(wantsFirstSteps({ onboardedAt: daysAgo(0), uiPrefs: {} }, now)).toBe(true);
    expect(wantsFirstSteps({ onboardedAt: daysAgo(FIRST_STEPS_DAYS - 1), uiPrefs: {} }, now)).toBe(true);
    expect(wantsFirstSteps({ onboardedAt: daysAgo(FIRST_STEPS_DAYS), uiPrefs: {} }, now)).toBe(false);
    expect(wantsFirstSteps({ onboardedAt: daysAgo(1), uiPrefs: { firstStepsHiddenAt: daysAgo(0).toISOString() } }, now)).toBe(false);
    expect(wantsFirstSteps({ onboardedAt: null, uiPrefs: {} }, now)).toBe(false);
  });
});
