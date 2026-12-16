import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getExerciseOptions, getPlansWithItems } from "@/lib/data/training";
import { availableEquipment } from "@/lib/training/equipment";
import { detailsFrom } from "@/lib/training/options";
import { ExerciseForm } from "../_components/exercise-form";
import { ExerciseLibrary } from "../_components/exercise-library";
import { TreinoNav } from "../_components/treino-nav";

export const metadata: Metadata = { title: "Exercícios" };

export default async function ExercisesPage() {
  const { user, profile } = await getContext();
  const equipment = availableEquipment(profile.equipment, profile.trainingPlace);
  const [exercises, plans] = await Promise.all([getExerciseOptions(user.id), getPlansWithItems(user.id)]);
  const usage = new Map<string, number>();
  for (const plan of plans) for (const id of new Set(plan.items.map((i) => i.exerciseId))) usage.set(id, (usage.get(id) ?? 0) + 1);

  const byId = new Map(exercises.map((e) => [e.id, e]));
  return (
    <div>
      <PageHeader
        eyebrow="Treino"
        title="Exercícios"
        subtitle="Musculação, treinos em casa, aeróbicos e alongamentos. Toque para ver a demonstração, a execução, os cuidados e as alternativas."
        actions={
          <SheetButton title="Novo exercício" label="Novo" icon={<Plus className="size-4" />} size="md">
            <ExerciseForm />
          </SheetButton>
        }
      />
      <TreinoNav />
      <ExerciseLibrary
        items={exercises.map((e) => ({
          id: e.id,
          name: e.name,
          muscleGroup: e.muscleGroup,
          category: e.category,
          equipment: e.equipment,
          measure: e.measure,
          custom: Boolean(e.userId),
          usedInPlans: usage.get(e.id) ?? 0,
          details: detailsFrom(e, byId),
        }))}
        equipment={[...equipment.tags]}
        equipmentInformed={equipment.informed}
      />
    </div>
  );
}
