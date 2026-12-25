import { describe, expect, it } from "vitest";
import { cleanMemory, MAX_MEMORY_LENGTH, memoryKey } from "@/lib/ai/memory";
import { PAYLOADS } from "@/lib/ai/pending";
import { normalizeMessage, parseWeekdays } from "@/lib/ai/text-parse";
import { speechErrorMessage } from "@/lib/client/speech";
import { parseTheme } from "@/lib/theme";
import { EXERCISE_LIBRARY } from "@/lib/training/exercise-library";
import { bestExerciseMatch, exerciseScore, searchExercises } from "@/lib/training/exercise-search";
import { TEMPLATE_SETS } from "@/lib/training/templates";

const days = (text: string) => parseWeekdays(normalizeMessage(text));

describe("novas propostas do assistente (validadas de novo antes de executar)", () => {
  it("lembrança: frase curta, entre 3 e 200 caracteres", () => {
    expect(PAYLOADS.memoria.safeParse({ content: "Prefiro treinar de manhã" }).success).toBe(true);
    expect(PAYLOADS.memoria.safeParse({ content: "ok" }).success).toBe(false);
    expect(PAYLOADS.memoria.safeParse({ content: "x".repeat(201) }).success).toBe(false);
  });

  it("ficha: plano pronto ou ficha personalizada com limites de séries, repetições e descanso", () => {
    expect(PAYLOADS.ficha.safeParse({ templateSet: "academia-iniciante", plan: null }).success).toBe(true);
    const plan = { name: "Pernas", focus: "", weekdays: [1, 4], items: [{ slug: "agachamento-goblet", sets: 3, reps: "10-12", restSeconds: 90 }] };
    expect(PAYLOADS.ficha.safeParse({ templateSet: null, plan }).success).toBe(true);
    expect(PAYLOADS.ficha.safeParse({ templateSet: null, plan: { ...plan, items: [] } }).success).toBe(false);
    expect(PAYLOADS.ficha.safeParse({ templateSet: null, plan: { ...plan, items: [{ ...plan.items[0], sets: 30 }] } }).success).toBe(false);
    expect(PAYLOADS.ficha.safeParse({ templateSet: null, plan: { ...plan, weekdays: [7] } }).success).toBe(false);
  });

  it("lembretes: só campos conhecidos, com faixas válidas, e ao menos uma mudança", () => {
    expect(PAYLOADS.lembretes.safeParse({ changes: { hydration: true, hydrationIntervalMin: 90 } }).success).toBe(true);
    expect(PAYLOADS.lembretes.safeParse({ changes: {} }).success).toBe(false);
    expect(PAYLOADS.lembretes.safeParse({ changes: { hydrationIntervalMin: 15 } }).success).toBe(false);
    expect(PAYLOADS.lembretes.safeParse({ changes: { stretchTime: "7h" } }).success).toBe(false);
    expect(PAYLOADS.lembretes.safeParse({ changes: { maxPerDay: 21 } }).success).toBe(false);
    // Campos desconhecidos são descartados, nunca gravados no perfil.
    const parsed = PAYLOADS.lembretes.parse({ changes: { gym: false, admin: true } });
    expect(parsed.changes).toEqual({ gym: false });
  });

  it("rotina de treino: ao menos um dia, horário HH:MM e duração entre 10 e 240 min", () => {
    expect(PAYLOADS.rotina_treino.safeParse({ gymDays: [1, 3, 5], gymTime: "07:00", gymDurationMin: 60 }).success).toBe(true);
    expect(PAYLOADS.rotina_treino.safeParse({ gymDays: [1, 3, 5], gymTime: "07:00", gymDurationMin: null }).success).toBe(true);
    expect(PAYLOADS.rotina_treino.safeParse({ gymDays: [], gymTime: "07:00", gymDurationMin: null }).success).toBe(false);
    expect(PAYLOADS.rotina_treino.safeParse({ gymDays: [1], gymTime: "25:00", gymDurationMin: null }).success).toBe(false);
    expect(PAYLOADS.rotina_treino.safeParse({ gymDays: [1], gymTime: "07:00", gymDurationMin: 5 }).success).toBe(false);
  });

  it("os códigos dos planos prontos que o assistente pode propor existem", () => {
    expect(TEMPLATE_SETS.map((s) => s.key)).toEqual(expect.arrayContaining(["academia-iniciante", "casa-intermediario", "ar-livre-avancado"]));
  });
});

describe("memória do assistente", () => {
  it("compara sem acentos, pontuação nem caixa", () => {
    expect(memoryKey("Prefiro treinar de MANHÃ!")).toBe(memoryKey("prefiro treinar de manha"));
    expect(memoryKey("Não como carne")).not.toBe(memoryKey("Como carne"));
  });

  it("limpa espaços e corta no limite", () => {
    expect(cleanMemory("  treino   às 7h  ")).toBe("treino às 7h");
    expect(cleanMemory("a".repeat(500))).toHaveLength(MAX_MEMORY_LENGTH);
  });
});

describe("busca de exercícios da biblioteca", () => {
  it("encontra pelo nome, com ou sem acento e no plural", () => {
    expect(bestExerciseMatch(EXERCISE_LIBRARY, "prancha")?.name).toMatch(/^Prancha/);
    expect(bestExerciseMatch(EXERCISE_LIBRARY, "flexao de bracos")?.name).toBe("Flexão de braços");
    expect(bestExerciseMatch(EXERCISE_LIBRARY, "agachamentos")?.name).toMatch(/^Agachamento/);
    expect(bestExerciseMatch(EXERCISE_LIBRARY, "Supino reto")?.name).toMatch(/^Supino reto/);
  });

  it("não inventa correspondência para o que não é exercício", () => {
    expect(bestExerciseMatch(EXERCISE_LIBRARY, "dormir melhor")).toBeNull();
    expect(bestExerciseMatch(EXERCISE_LIBRARY, "xyz")).toBeNull();
    expect(exerciseScore(EXERCISE_LIBRARY[0]!, "")).toBe(0);
  });

  it("lista variações do mesmo movimento, a mais parecida primeiro", () => {
    const list = searchExercises(EXERCISE_LIBRARY, "remada", 10);
    expect(list.length).toBeGreaterThan(1);
    expect(list.every((e) => /remada/i.test(e.name))).toBe(true);
  });

  it("todo exercício da biblioteca tem slug único (usado nas fichas do assistente)", () => {
    const slugs = EXERCISE_LIBRARY.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});

describe("dias da semana em pedidos ao assistente", () => {
  it("lista, intervalo e expressões comuns", () => {
    expect(days("quero treinar segunda, quarta e sexta às 7h")).toEqual([1, 3, 5]);
    expect(days("de segunda a sexta")).toEqual([1, 2, 3, 4, 5]);
    expect(days("de sexta-feira a domingo")).toEqual([0, 5, 6]);
    expect(days("todos os dias")).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(days("nos dias úteis")).toEqual([1, 2, 3, 4, 5]);
    expect(days("terças e quintas")).toEqual([2, 4]);
    expect(days("amanhã às 7h")).toEqual([]);
  });
});

describe("tema e voz", () => {
  it("tema escolhido no cookie, claro (fundo branco) por padrão", () => {
    expect(parseTheme("claro")).toBe("claro");
    expect(parseTheme("auto")).toBe("auto");
    expect(parseTheme("escuro")).toBe("escuro");
    expect(parseTheme(undefined)).toBe("claro");
    expect(parseTheme("<script>")).toBe("claro");
  });

  it("mensagens claras para erros do reconhecimento de fala", () => {
    expect(speechErrorMessage("not-allowed")).toMatch(/permissão/);
    expect(speechErrorMessage("no-speech")).toMatch(/Não ouvi/);
    expect(speechErrorMessage("aborted")).toBeNull();
  });
});
