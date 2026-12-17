import { describe, expect, it } from "vitest";
import { completionValues, durationFromText, durationText, isTimedExercise, targetOf } from "@/lib/training/completion";

const empty = { reps: null, loadKg: 20, durationSec: null };

describe("marcar série como feita com qualquer meta de ficha de instrutor", () => {
  it("repetições: número exato, faixa (o menor), 'a' e falha/máx", () => {
    expect(targetOf("repeticoes", "10")).toEqual({ field: "reps", value: 10 });
    expect(targetOf("repeticoes", "8-12")).toEqual({ field: "reps", value: 8 });
    expect(targetOf("repeticoes", "8 a 12")).toEqual({ field: "reps", value: 8 });
    expect(targetOf("repeticoes", "10 cada lado")).toEqual({ field: "reps", value: 10 });
    expect(targetOf("repeticoes", "falha")).toEqual({ field: "reps", value: null });
    expect(targetOf("repeticoes", "máx")).toEqual({ field: "reps", value: null });
    expect(targetOf("repeticoes", null)).toEqual({ field: "reps", value: null });
  });

  it("tempo: segundos, faixas, minutos (também em exercício de repetições, como esteira), horas e mm:ss", () => {
    expect(targetOf("tempo", "30s")).toEqual({ field: "tempo", seconds: 30, unit: "s" });
    expect(targetOf("tempo", "20-30s")).toEqual({ field: "tempo", seconds: 20, unit: "s" });
    expect(targetOf("tempo", "30s cada perna")).toEqual({ field: "tempo", seconds: 30, unit: "s" });
    expect(targetOf("tempo", "45")).toEqual({ field: "tempo", seconds: 45, unit: "s" });
    expect(targetOf("repeticoes", "20 min")).toEqual({ field: "tempo", seconds: 1200, unit: "min" });
    expect(targetOf("repeticoes", "20-30 min")).toEqual({ field: "tempo", seconds: 1200, unit: "min" });
    expect(targetOf("repeticoes", "5 min (aquecimento)")).toEqual({ field: "tempo", seconds: 300, unit: "min" });
    expect(targetOf("repeticoes", "1,5 min")).toEqual({ field: "tempo", seconds: 90, unit: "min" });
    expect(targetOf("repeticoes", "1h")).toEqual({ field: "tempo", seconds: 3600, unit: "min" });
    expect(targetOf("tempo", "1:30")).toEqual({ field: "tempo", seconds: 90, unit: "s" });
    expect(targetOf("tempo", "máx")).toEqual({ field: "tempo", seconds: null, unit: "s" });
  });

  it("o que foi digitado vale; o que ficou em branco vem da ficha; sem número, marca sem inventar", () => {
    expect(completionValues(targetOf("repeticoes", "8-12"), empty)).toEqual({ reps: 8, loadKg: 20, durationSec: null });
    expect(completionValues(targetOf("repeticoes", "8-12"), { ...empty, reps: 11 })).toEqual({ reps: 11, loadKg: 20, durationSec: null });
    expect(completionValues(targetOf("repeticoes", "falha"), empty)).toEqual(empty);
    expect(completionValues(targetOf("repeticoes", "20 min"), empty)).toEqual({ reps: null, loadKg: 20, durationSec: 1200 });
    expect(completionValues(targetOf("tempo", "20-30s"), { ...empty, durationSec: 28 })).toEqual({ reps: null, loadKg: 20, durationSec: 28 });
  });

  it("exercício por tempo e campos em minutos ou segundos", () => {
    expect(isTimedExercise("tempo", "30s")).toBe(true);
    expect(isTimedExercise("repeticoes", "20 min")).toBe(true);
    expect(isTimedExercise("repeticoes", "8-12")).toBe(false);
    expect(durationText(1200, "min")).toBe("20");
    expect(durationText(90, "min")).toBe("1,5");
    expect(durationText(45, "s")).toBe("45");
    expect(durationText(null, "min")).toBe("");
    expect(durationFromText("1,5", "min")).toBe(90);
    expect(durationFromText("20", "min")).toBe(1200);
    expect(durationFromText("45", "s")).toBe(45);
    expect(durationFromText("", "s")).toBeNull();
    expect(durationFromText("abc", "s")).toBeNull();
  });
});
