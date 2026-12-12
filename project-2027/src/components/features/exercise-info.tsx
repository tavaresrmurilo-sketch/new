import { Badge } from "@/components/ui/badge";
import { ExerciseDemo } from "@/components/features/exercise-demo";
import { CATEGORY_LABEL, MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import type { ExerciseDetails } from "@/lib/training/options";

const label = (map: Record<string, string>, key: string) => map[key] ?? key;

/**
 * "Como fazer": demonstração animada (quando existe uma fiel ao movimento), músculos, equipamento,
 * execução, segurança e benefícios. Usado na biblioteca, na ficha e durante o treino.
 */
export function ExerciseInfo({ exercise, note }: { exercise: ExerciseDetails; note?: string }) {
  const hasText = exercise.instructions || exercise.safetyTips || exercise.benefit;
  return (
    <div className="space-y-5 text-sm leading-relaxed">
      <div className="flex flex-wrap gap-2">
        <Badge>{label(MUSCLE_GROUP_LABEL, exercise.muscleGroup)}</Badge>
        <Badge>{label(CATEGORY_LABEL, exercise.category)}</Badge>
        <Badge>{exercise.equipment}</Badge>
        {exercise.measure === "tempo" && <Badge tone="accent">Registrado por tempo</Badge>}
      </div>
      {exercise.demo && <ExerciseDemo pattern={exercise.demo} name={exercise.name} />}
      {note && <p className="rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-muted">{note}</p>}
      {exercise.instructions && (
        <div>
          <p className="label-caps mb-1.5">Como executar</p>
          <p className="whitespace-pre-line text-fg/90">{exercise.instructions}</p>
        </div>
      )}
      {exercise.safetyTips && (
        <div>
          <p className="label-caps mb-1.5 text-warn">Segurança</p>
          <p className="whitespace-pre-line text-muted">{exercise.safetyTips}</p>
        </div>
      )}
      {exercise.benefit && (
        <div>
          <p className="label-caps mb-1.5 text-accent-bright">Benefícios</p>
          <p className="whitespace-pre-line text-muted">{exercise.benefit}</p>
        </div>
      )}
      {!hasText && <p className="text-muted">Exercício personalizado, sem instruções cadastradas.</p>}
    </div>
  );
}
