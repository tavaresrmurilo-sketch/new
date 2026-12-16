import { Copy, Pencil, Plus } from "lucide-react";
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
import { availableEquipment } from "@/lib/training/equipment";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { detailsFrom, toExerciseOption } from "@/lib/training/options";
import { schemeOf } from "@/lib/training/set-scheme";
import { isUuid } from "@/lib/validation";
import { deletePlan, duplicatePlan, togglePlanActive } from "../../actions";
import { AddPlanItemForm, PlanItemRow } from "../../_components/plan-item-forms";
import { PlanForm } from "../../_components/plan-form";
import { planColor } from "../../_components/plan-color";
import { TreinoNav } from "../../_components/treino-nav";

export const metadata: Metadata = { title: "Ficha" };

export default async function PlanPage({ params, searchParams }: PageProps<"/treino/fichas/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const { user, profile, tz } = await getContext();
  const [plan, exercises] = await Promise.all([getPlan(user.id, id), getExerciseOptions(user.id)]);
  if (!plan) notFound();
  const options = exercises.map(toExerciseOption);
  // Exercícios arquivados continuam na ficha: os detalhes vêm da lista completa quando existem.
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const equipment = availableEquipment(profile.equipment, profile.trainingPlace);
  const swap = { options, equipment: [...equipment.tags], equipmentInformed: equipment.informed };
  const days = [...plan.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const justCopied = sp.copia === "1";
  const justImported = sp.importada === "1";
  const fromReminder = sp.lembrete === "1";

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
              <PlanForm defaults={{ id: plan.id, name: plan.name, focus: plan.focus, notes: plan.notes, weekdays: plan.weekdays, color: plan.color, reminderTime: plan.reminderTime }} />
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

      {justCopied && (
        <div className="mb-4 rounded-card border border-accent-line bg-accent-soft px-5 py-4 text-sm text-fg">
          Cópia criada. Ela começa sem dias fixos para não coincidir com a ficha original: toque em <Pencil className="inline size-3.5" aria-label="editar" /> para escolher os dias e ajustar o nome.
        </div>
      )}

      {fromReminder && plan.isActive && plan.items.length > 0 && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-card border border-accent-line bg-accent-soft px-5 py-4">
          <p className="min-w-0 flex-1 text-sm text-fg">
            <strong className="font-semibold">Hora do treino!</strong> Quando estiver pronto, toque em Iniciar: o cronômetro começa só então.
          </p>
          <StartWorkoutButton planId={plan.id} label="Iniciar treino" />
        </div>
      )}

      {justImported && (
        <div role="status" className="mb-4 rounded-card border border-accent-line bg-accent-soft px-5 py-4 text-sm text-fg">
          Ficha importada. Confira os dias e o horário em <Pencil className="inline size-3.5" aria-label="editar" />: o lembrete de academia leva direto para esta ficha.
        </div>
      )}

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
                item={{ id: item.id, sets: item.sets, reps: item.reps, targetLoadKg: item.targetLoadKg, restSeconds: item.restSeconds, notes: item.notes, exerciseName: item.exercise.name, measure: item.exercise.measure, scheme: schemeOf(item) }}
                index={i}
                isFirst={i === 0}
                isLast={i === plan.items.length - 1}
                muscleLabel={MUSCLE_GROUP_LABEL[item.exercise.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? item.exercise.muscleGroup}
                equipment={item.exercise.equipment}
                info={byId.has(item.exerciseId) ? detailsFrom(byId.get(item.exerciseId)!, byId) : undefined}
                target={{ id: item.exerciseId, name: item.exercise.name, muscleGroup: item.exercise.muscleGroup, category: byId.get(item.exerciseId)?.category ?? "forca", equipment: item.exercise.equipment, measure: item.exercise.measure }}
                swap={swap}
                options={options}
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
        <ActionButton action={duplicatePlan.bind(null, plan.id)} variant="secondary">
          <Copy className="size-3.5" /> Duplicar ficha
        </ActionButton>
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
