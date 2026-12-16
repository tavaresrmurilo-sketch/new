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

type DetailSource = Pick<Exercise, "name" | "muscleGroup" | "category" | "equipment" | "measure" | "instructions" | "safetyTips" | "benefit" | "slug" | "userId">;

/**
 * "Como fazer" do exercício. Exercício da pessoa ligado a um da biblioteca (mesmo movimento com o
 * nome da ficha) usa a demonstração e os textos do da biblioteca quando não tem os próprios.
 */
export function toExerciseDetails(e: DetailSource, base?: DetailSource | null): ExerciseDetails {
  const from = e.userId && base && !base.userId ? base : null;
  return {
    name: e.name,
    muscleGroup: e.muscleGroup,
    category: e.category,
    equipment: e.equipment,
    measure: e.measure,
    instructions: e.instructions || from?.instructions || "",
    safetyTips: e.safetyTips || from?.safetyTips || "",
    benefit: e.benefit || from?.benefit || "",
    // A demonstração vem da biblioteca (do próprio exercício ou do exercício-base).
    demo: e.userId ? (from ? demoPatternFor(from.slug) : null) : demoPatternFor(e.slug),
  };
}

/** Atalho: detalhes de um exercício procurando o exercício-base no mesmo mapa. */
export function detailsFrom<T extends DetailSource & { basedOnId?: string | null }>(e: T, byId: Map<string, T>): ExerciseDetails {
  return toExerciseDetails(e, e.basedOnId ? byId.get(e.basedOnId) : null);
}
