import type { Exercise } from "@/lib/db/schema";
import { demoPatternFor } from "@/lib/training/demo-patterns";

/** Exercício como opção de escolha (seletor, substituição), sem os textos longos. */
export type ExerciseOption = {
  id: string;
  name: string;
  muscleGroup: string;
  category: string;
  equipment: string;
  measure: string;
  custom: boolean;
};

export function toExerciseOption(e: Pick<Exercise, "id" | "name" | "muscleGroup" | "category" | "equipment" | "measure" | "userId">): ExerciseOption {
  return { id: e.id, name: e.name, muscleGroup: e.muscleGroup, category: e.category, equipment: e.equipment, measure: e.measure, custom: Boolean(e.userId) };
}

/** Textos do "como fazer" de um exercício, com a demonstração animada quando existe. */
export type ExerciseDetails = {
  name: string;
  muscleGroup: string;
  category: string;
  equipment: string;
  measure: string;
  instructions: string;
  safetyTips: string;
  benefit: string;
  demo: string | null;
};

export function toExerciseDetails(
  e: Pick<Exercise, "name" | "muscleGroup" | "category" | "equipment" | "measure" | "instructions" | "safetyTips" | "benefit" | "slug" | "userId">,
): ExerciseDetails {
  return {
    name: e.name,
    muscleGroup: e.muscleGroup,
    category: e.category,
    equipment: e.equipment,
    measure: e.measure,
    instructions: e.instructions,
    safetyTips: e.safetyTips,
    benefit: e.benefit,
    // Só exercícios da biblioteca têm demonstração (os criados pela pessoa não têm slug).
    demo: e.userId ? null : demoPatternFor(e.slug),
  };
}
