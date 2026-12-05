"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { addPlanItem, movePlanItem, removePlanItem, updatePlanItem } from "../actions";
import { ExercisePicker, type ExerciseOption } from "./exercise-picker";

export function AddPlanItemForm({ planId, options }: { planId: string; options: ExerciseOption[] }) {
  const [measure, setMeasure] = useState("reps");
  return (
    <ActionForm action={addPlanItem} className="space-y-4">
      <input type="hidden" name="planId" value={planId} />
      <ExercisePicker options={options} onPick={(o) => setMeasure(o.measure)} />
      <div className="grid grid-cols-3 gap-3">
        <Field label="Séries" htmlFor="add-sets">
          <Input id="add-sets" name="sets" type="number" inputMode="numeric" min={1} max={12} defaultValue={3} required />
        </Field>
        <Field label={measure === "tempo" ? "Tempo" : "Repetições"} htmlFor="add-reps">
          <Input id="add-reps" name="reps" defaultValue={measure === "tempo" ? "30s" : "10"} key={measure} required maxLength={20} />
        </Field>
        <Field label="Descanso (s)" htmlFor="add-rest">
          <Input id="add-rest" name="restSeconds" type="number" inputMode="numeric" min={0} max={600} step={15} defaultValue={90} required />
        </Field>
      </div>
      <Field label="Carga-alvo em kg (opcional)" htmlFor="add-load" hint="Defina com o instrutor. Deixe em branco se ainda não houver.">
        <Input id="add-load" name="targetLoadKg" type="number" inputMode="decimal" min={0} max={500} step={0.5} />
      </Field>
      <Field label="Observações (opcional)" htmlFor="add-notes">
        <Textarea id="add-notes" name="notes" rows={2} maxLength={500} placeholder="Ex.: cadência controlada, foco na aterrissagem" />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Adicionar à ficha
      </SubmitButton>
    </ActionForm>
  );
}

export type PlanItemData = {
  id: string;
  sets: number;
  reps: string;
  targetLoadKg: number | null;
  restSeconds: number;
  notes: string;
  exerciseName: string;
  measure: string;
};

export function PlanItemEditor({ item, isFirst, isLast }: { item: PlanItemData; isFirst: boolean; isLast: boolean }) {
  return (
    <div>
      <ActionForm action={updatePlanItem} keepOpen className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <input type="hidden" name="id" value={item.id} />
        <Field label="Séries" htmlFor={`sets-${item.id}`}>
          <Input id={`sets-${item.id}`} name="sets" type="number" inputMode="numeric" min={1} max={12} defaultValue={item.sets} required className="h-11" />
        </Field>
        <Field label={item.measure === "tempo" ? "Tempo" : "Reps"} htmlFor={`reps-${item.id}`}>
          <Input id={`reps-${item.id}`} name="reps" defaultValue={item.reps} required maxLength={20} className="h-11" />
        </Field>
        <Field label="Carga (kg)" htmlFor={`load-${item.id}`}>
          <Input id={`load-${item.id}`} name="targetLoadKg" type="number" inputMode="decimal" min={0} max={500} step={0.5} defaultValue={item.targetLoadKg ?? ""} className="h-11" />
        </Field>
        <Field label="Descanso (s)" htmlFor={`rest-${item.id}`}>
          <Input id={`rest-${item.id}`} name="restSeconds" type="number" inputMode="numeric" min={0} max={600} step={15} defaultValue={item.restSeconds} required className="h-11" />
        </Field>
        <Field label="Observações" htmlFor={`notes-${item.id}`} className="col-span-2 sm:col-span-4">
          <Textarea id={`notes-${item.id}`} name="notes" defaultValue={item.notes} rows={2} maxLength={500} />
        </Field>
        <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-4">
          <SubmitButton size="sm">Salvar</SubmitButton>
          <span className="flex-1" />
          <ActionButton action={() => movePlanItem(item.id, "up")} variant="ghost" size="icon-sm" ariaLabel="Mover para cima" title="Mover para cima">
            <ArrowUp className={isFirst ? "size-4 opacity-30" : "size-4"} />
          </ActionButton>
          <ActionButton action={() => movePlanItem(item.id, "down")} variant="ghost" size="icon-sm" ariaLabel="Mover para baixo" title="Mover para baixo">
            <ArrowDown className={isLast ? "size-4 opacity-30" : "size-4"} />
          </ActionButton>
          <ConfirmButton action={() => removePlanItem(item.id)} size="sm" confirmLabel="Remover?" ariaLabel={`Remover ${item.exerciseName}`}>
            <Trash2 className="size-4" />
          </ConfirmButton>
        </div>
      </ActionForm>
    </div>
  );
}
