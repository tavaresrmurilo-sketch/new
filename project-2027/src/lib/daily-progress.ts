/**
 * Progresso do dia (função pura, testável): combina hidratação, hábitos, refeições e treino em
 * uma visão única. Só entram as partes que se aplicam ao dia — sem treino previsto, o treino não
 * pesa; sem hábitos para hoje, os hábitos não pesam.
 */
import { decimalText } from "@/lib/number";

export type WorkoutState = "feito" | "pendente" | "descanso" | "livre";

export type DailyProgressInput = {
  waterMl: number;
  waterGoalMl: number;
  habitsDone: number;
  habitsTarget: number;
  mealsDone: number;
  mealsPlanned: number;
  workout: WorkoutState;
  workoutTime?: string | null;
};

export type ProgressPart = {
  key: "agua" | "habitos" | "refeicoes" | "treino";
  label: string;
  value: number;
  detail: string;
  done: boolean;
  href: string;
};

export type DailyProgress = { parts: ProgressPart[]; overall: number | null; completed: number };

const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
const liters = (ml: number) => decimalText(ml / 1000, 2);

export function computeDailyProgress(input: DailyProgressInput): DailyProgress {
  const parts: ProgressPart[] = [];
  if (input.waterGoalMl > 0) {
    const value = clamp(input.waterMl / input.waterGoalMl);
    parts.push({ key: "agua", label: "Água", value, detail: `${liters(input.waterMl)} de ${liters(input.waterGoalMl)} L`, done: value >= 1, href: "/recuperacao" });
  }
  if (input.habitsTarget > 0) {
    const value = clamp(input.habitsDone / input.habitsTarget);
    parts.push({ key: "habitos", label: "Hábitos", value, detail: `${Math.min(input.habitsDone, input.habitsTarget)} de ${input.habitsTarget}`, done: value >= 1, href: "/hoje#habitos" });
  }
  if (input.mealsPlanned > 0) {
    const value = clamp(input.mealsDone / input.mealsPlanned);
    parts.push({
      key: "refeicoes",
      label: "Refeições",
      value,
      detail: `${Math.min(input.mealsDone, input.mealsPlanned)} de ${input.mealsPlanned} registradas`,
      done: value >= 1,
      href: "/nutricao",
    });
  }
  if (input.workout === "feito" || input.workout === "pendente") {
    const done = input.workout === "feito";
    parts.push({
      key: "treino",
      label: "Treino",
      value: done ? 1 : 0,
      detail: done ? "Concluído" : input.workoutTime ? `Previsto para ${input.workoutTime}` : "Previsto para hoje",
      done,
      href: "/treino",
    });
  }
  const overall = parts.length === 0 ? null : parts.reduce((sum, p) => sum + p.value, 0) / parts.length;
  return { parts, overall, completed: parts.filter((p) => p.done).length };
}
