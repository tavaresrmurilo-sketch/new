"use client";

import { ArrowDown, ArrowUp, Info, Pencil } from "lucide-react";
import { useState } from "react";
import { ExerciseInfo } from "@/components/features/exercise-info";
import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SheetButton, useSheet } from "@/components/ui/sheet";
import type { EquipmentTag, SubstituteCandidate } from "@/lib/training/equipment";
import type { ExerciseDetails } from "@/lib/training/options";
import { addPlanItem, movePlanItem, removePlanItem, replacePlanItemExercise, updatePlanItem } from "../actions";
import { ExercisePicker, type ExerciseOption } from "./exercise-picker";
import { SubstituteList } from "./substitute-list";

type FormAction = (formData: FormData) => Promise<FormResult | void>;
type IdAction = (id: string) => Promise<FormResult | void>;
type MoveAction = (id: string, direction: "up" | "down") => Promise<FormResult | void>;

/** Ações usadas pelos formulários: as da pessoa por padrão, ou as do link do profissional. */
export type PlanItemActions = { add: FormAction; update: FormAction; remove: IdAction; move: MoveAction; replace?: FormAction };

/** O que a troca de exercício precisa: as opções e os equipamentos disponíveis. */
export type SwapContext = { options: ExerciseOption[]; equipment: EquipmentTag[]; equipmentInformed: boolean };

const ATHLETE_ACTIONS: PlanItemActions = { add: addPlanItem, update: updatePlanItem, remove: removePlanItem, move: movePlanItem, replace: replacePlanItemExercise };

export function AddPlanItemForm({ planId, options, actions = ATHLETE_ACTIONS }: { planId: string; options: ExerciseOption[]; actions?: PlanItemActions }) {
  const [measure, setMeasure] = useState("reps");
  return (
    <ActionForm action={actions.add} className="space-y-4">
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
      <Field label="Carga-alvo em kg (opcional)" htmlFor="add-load" hint="Comece leve e ajuste aos poucos. Deixe em branco se ainda não souber.">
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

function SwapSection({ item, target, swap, replace }: { item: PlanItemData; target: SubstituteCandidate; swap: SwapContext; replace: FormAction }) {
  const sheet = useSheet();
  const [other, setOther] = useState(false);
  const pick = async (exerciseId: string) => {
    const fd = new FormData();
    fd.set("id", item.id);
    fd.set("exerciseId", exerciseId);
    const result = await replace(fd);
    if (!result || result.ok) sheet?.close();
    return result;
  };
  return (
    <div className="border-t border-line pt-4">
      <p className="label-caps mb-1">Trocar exercício</p>
      <p className="mb-3 text-xs leading-relaxed text-muted">Séries, repetições e descanso continuam; a carga-alvo é limpa porque muda com o exercício.</p>
      <SubstituteList target={target} options={swap.options} equipment={swap.equipment} equipmentInformed={swap.equipmentInformed} onPick={pick} limit={4} />
      {other ? (
        <ActionForm
          action={async (fd) => {
            const result = await replace(fd);
            if (!result || result.ok) sheet?.close();
            return result;
          }}
          className="mt-4 space-y-3"
        >
          <input type="hidden" name="id" value={item.id} />
          <ExercisePicker options={swap.options.filter((o) => o.id !== target.id)} />
          <SubmitButton size="md" className="w-full">
            Trocar pelo escolhido
          </SubmitButton>
        </ActionForm>
      ) : (
        <button type="button" onClick={() => setOther(true)} className="mt-3 text-[13px] font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
          Escolher outro exercício da lista
        </button>
      )}
    </div>
  );
}

function PlanItemEditForm({ item, actions, target, swap }: { item: PlanItemData; actions: PlanItemActions; target?: SubstituteCandidate; swap?: SwapContext }) {
  const sheet = useSheet();
  return (
    <div className="space-y-5">
      <ActionForm action={actions.update} className="grid grid-cols-2 gap-3">
        <input type="hidden" name="id" value={item.id} />
        <Field label="Séries" htmlFor={`sets-${item.id}`}>
          <Input id={`sets-${item.id}`} name="sets" type="number" inputMode="numeric" min={1} max={12} defaultValue={item.sets} required />
        </Field>
        <Field label={item.measure === "tempo" ? "Tempo" : "Repetições"} htmlFor={`reps-${item.id}`}>
          <Input id={`reps-${item.id}`} name="reps" defaultValue={item.reps} required maxLength={20} />
        </Field>
        <Field label="Carga-alvo (kg)" htmlFor={`load-${item.id}`}>
          <Input id={`load-${item.id}`} name="targetLoadKg" type="number" inputMode="decimal" min={0} max={500} step={0.5} defaultValue={item.targetLoadKg ?? ""} />
        </Field>
        <Field label="Descanso (s)" htmlFor={`rest-${item.id}`}>
          <Input id={`rest-${item.id}`} name="restSeconds" type="number" inputMode="numeric" min={0} max={600} step={15} defaultValue={item.restSeconds} required />
        </Field>
        <Field label="Observações" htmlFor={`notes-${item.id}`} className="col-span-2">
          <Textarea id={`notes-${item.id}`} name="notes" defaultValue={item.notes} rows={3} maxLength={500} placeholder="Ex.: cadência controlada, foco na aterrissagem" />
        </Field>
        <SubmitButton size="lg" className="col-span-2 w-full">
          Salvar alterações
        </SubmitButton>
      </ActionForm>
      {swap && target && actions.replace && <SwapSection item={item} target={target} swap={swap} replace={actions.replace} />}
      <div className="border-t border-line pt-4">
        <ConfirmButton
          action={async () => {
            const result = await actions.remove(item.id);
            if (!result || result.ok) sheet?.close();
            return result;
          }}
          confirmLabel="Remover da ficha?"
        >
          Remover da ficha
        </ConfirmButton>
      </div>
    </div>
  );
}

/** Linha compacta de um exercício da ficha: resumo, reordenação e edição em painel. */
export function PlanItemRow({
  item,
  index,
  isFirst,
  isLast,
  muscleLabel,
  equipment,
  actions = ATHLETE_ACTIONS,
  info,
  target,
  swap,
}: {
  item: PlanItemData;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  muscleLabel: string;
  equipment: string;
  actions?: PlanItemActions;
  /** "Como fazer" com a demonstração, quando disponível. */
  info?: ExerciseDetails;
  /** Exercício atual e contexto para a troca. */
  target?: SubstituteCandidate;
  swap?: SwapContext;
}) {
  const details = [
    `${item.sets} × ${item.reps}`,
    item.targetLoadKg ? `${item.targetLoadKg.toLocaleString("pt-BR")} kg` : null,
    item.restSeconds > 0 ? `${item.restSeconds} s de descanso` : "sem descanso",
  ].filter(Boolean);
  return (
    <div className="flex items-start gap-3 rounded-card border border-line bg-surface p-4">
      <span className="num flex size-8 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-sm font-bold text-muted">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold leading-snug text-fg">{item.exerciseName}</p>
        <p className="mt-0.5 text-xs text-muted">
          {muscleLabel} · {equipment}
        </p>
        <p className="num mt-2 text-[17px] font-semibold tracking-wide text-fg">{details.join(" · ")}</p>
        {item.notes && <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{item.notes}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1">
        <SheetButton title={item.exerciseName} ariaLabel={`Editar ${item.exerciseName}`} icon={<Pencil className="size-4" />} variant="secondary" size="icon-sm">
          <PlanItemEditForm item={item} actions={actions} target={target} swap={swap} />
        </SheetButton>
        {info && (
          <SheetButton title={item.exerciseName} ariaLabel={`Como fazer: ${item.exerciseName}`} icon={<Info className="size-4" />} variant="ghost" size="icon-sm">
            <ExerciseInfo exercise={info} />
          </SheetButton>
        )}
        {!isFirst && (
          <ActionButton action={() => actions.move(item.id, "up")} variant="ghost" size="icon-sm" ariaLabel={`Mover ${item.exerciseName} para cima`}>
            <ArrowUp className="size-4" />
          </ActionButton>
        )}
        {!isLast && (
          <ActionButton action={() => actions.move(item.id, "down")} variant="ghost" size="icon-sm" ariaLabel={`Mover ${item.exerciseName} para baixo`}>
            <ArrowDown className="size-4" />
          </ActionButton>
        )}
      </div>
    </div>
  );
}
