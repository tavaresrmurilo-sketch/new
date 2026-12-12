import { Pencil, Plus } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getExerciseOptions, getPlan } from "@/lib/data/training";
import { weekdayLong } from "@/lib/dates";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { isUuid } from "@/lib/validation";
import { deletePlan, togglePlanActive } from "../../actions";
import { AddPlanItemForm, PlanItemRow } from "../../_components/plan-item-forms";
import { PlanForm } from "../../_components/plan-form";
import { planColor } from "../../_components/plan-color";
import { TreinoNav } from "../../_components/treino-nav";

export const metadata: Metadata = { title: "Ficha" };

export default async function PlanPage({ params }: PageProps<"/treino/fichas/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, tz } = await getContext();
  const [plan, exercises] = await Promise.all([getPlan(user.id, id), getExerciseOptions(user.id)]);
  if (!plan) notFound();
  const options = exercises.map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment, measure: e.measure, custom: Boolean(e.userId) }));
  const days = [...plan.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: planColor(plan.color) }} /> Ficha de treino
          </span>
        }
        title={plan.name}
        subtitle={plan.focus || undefined}
        actions={
          <>
            <SheetButton title="Editar ficha" ariaLabel="Editar ficha" icon={<Pencil className="size-4" />} variant="secondary" size="icon">
              <PlanForm defaults={{ id: plan.id, name: plan.name, focus: plan.focus, notes: plan.notes, weekdays: plan.weekdays, color: plan.color }} />
            </SheetButton>
            {plan.isActive && plan.items.length > 0 && <StartWorkoutButton planId={plan.id} label="Iniciar" />}
          </>
        }
      />
      <TreinoNav />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {days.length === 0 ? <Badge>Sem dia fixo</Badge> : days.map((d) => <Badge key={d} tone="accent">{weekdayLong(d)}</Badge>)}
        {!plan.isActive && <Badge tone="warn">Arquivada</Badge>}
        <span className="text-[11px] text-dim">
          Atualizada em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: tz }).format(plan.updatedAt)}
          {plan.updatedBy === "instrutor" ? ` pelo profissional${plan.updatedByName ? ` ${plan.updatedByName}` : ""}` : ""}
        </span>
      </div>

      {plan.notes && (
        <Card className="mb-4">
          <CardBody className="pt-5">
            <p className="label-caps mb-2">Orientações</p>
            <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{plan.notes}</p>
          </CardBody>
        </Card>
      )}

      {plan.items.length === 0 ? (
        <Card>
          <EmptyState title="Ficha vazia" description="Adicione os exercícios com séries, repetições e descanso." />
        </Card>
      ) : (
        <ol className="space-y-2.5">
          {plan.items.map((item, i) => (
            <li key={item.id}>
              <PlanItemRow
                item={{ id: item.id, sets: item.sets, reps: item.reps, targetLoadKg: item.targetLoadKg, restSeconds: item.restSeconds, notes: item.notes, exerciseName: item.exercise.name, measure: item.exercise.measure }}
                index={i}
                isFirst={i === 0}
                isLast={i === plan.items.length - 1}
                muscleLabel={MUSCLE_GROUP_LABEL[item.exercise.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? item.exercise.muscleGroup}
                equipment={item.exercise.equipment}
              />
            </li>
          ))}
        </ol>
      )}

      <div className="mt-4">
        <SheetButton title="Adicionar exercício" label="Adicionar exercício" icon={<Plus className="size-4" />} variant="soft" size="lg" className="w-full">
          <AddPlanItemForm planId={plan.id} options={options} />
        </SheetButton>
      </div>

      <div className="mt-8 flex flex-wrap gap-2 border-t border-line pt-6">
        <ActionButton action={togglePlanActive.bind(null, plan.id, !plan.isActive)} variant="secondary">
          {plan.isActive ? "Arquivar ficha" : "Reativar ficha"}
        </ActionButton>
        <ConfirmButton action={deletePlan.bind(null, plan.id)} variant="ghost" confirmLabel="Excluir a ficha?">
          Excluir ficha
        </ConfirmButton>
      </div>
      <p className="mt-3 text-xs text-dim">Excluir a ficha não apaga os treinos já registrados no histórico.</p>
    </div>
  );
}
