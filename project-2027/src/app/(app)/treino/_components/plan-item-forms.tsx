"use client";

import { ArrowDown, ArrowUp, Copy, Info, Pencil } from "lucide-react";
import { useState } from "react";
import { ExerciseInfo } from "@/components/features/exercise-info";
import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SheetButton, useSheet } from "@/components/ui/sheet";
import type { EquipmentTag, SubstituteCandidate } from "@/lib/training/equipment";
import type { ExerciseDetails } from "@/lib/training/options";
import { describeScheme, type SetSchemeEntry } from "@/lib/training/set-scheme";
import { addPlanItem, duplicatePlanItem, movePlanItem, removePlanItem, replacePlanItemExercise, updatePlanItem } from "../actions";
import { ExercisePicker, type ExerciseOption } from "./exercise-picker";
import { SetSchemeEditor } from "./set-scheme-editor";
import { SubstituteList } from "./substitute-list";

type FormAction = (formData: FormData) => Promise<FormResult | void>;
type IdAction = (id: string) => Promise<FormResult | void>;
type MoveAction = (id: string, direction: "up" | "down") => Promise<FormResult | void>;

/** Ações usadas pelos formulários: as da pessoa por padrão, ou as do link do profissional. */
export type PlanItemActions = { add: FormAction; update: FormAction; remove: IdAction; move: MoveAction; replace?: FormAction; duplicate?: IdAction };

/** O que a troca de exercício precisa: as opções e os equipamentos disponíveis. */
export type SwapContext = { options: ExerciseOption[]; equipment: EquipmentTag[]; equipmentInformed: boolean };

const ATHLETE_ACTIONS: PlanItemActions = { add: addPlanItem, update: updatePlanItem, remove: removePlanItem, move: movePlanItem, replace: replacePlanItemExercise, duplicate: duplicatePlanItem };

const REST_CHIPS = [30, 45, 60, 90, 120];

/** Nome do exercício como na ficha, com sugestões da biblioteca e dos exercícios da pessoa. */
function ExerciseNameField({ id, options, defaultValue, onMeasure }: { id: string; options: ExerciseOption[]; defaultValue?: string; onMeasure?: (measure: string) => void }) {
  const listId = `${id}-sugestoes`;
  return (
    <Field label="Exercício" htmlFor={id} hint="Escreva como está na sua ficha. Se for um exercício da biblioteca, a demonstração aparece junto.">
      <Input
        id={id}
        name="exerciseName"
        list={listId}
        defaultValue={defaultValue}
        required
        minLength={2}
        maxLength={80}
        autoComplete="off"
        placeholder="Ex.: Supino reto com barra"
        onChange={(e) => {
          const hit = options.find((o) => o.name.toLowerCase() === e.target.value.trim().toLowerCase());
          if (hit) onMeasure?.(hit.measure);
        }}
      />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o.id} value={o.name} />
        ))}
      </datalist>
    </Field>
  );
}

/** Descanso entre as séries, com atalhos comuns. */
function RestField({ id, defaultValue }: { id: string; defaultValue: number }) {
  const [value, setValue] = useState(String(defaultValue));
  return (
    <Field label="Descanso entre as séries (segundos)" htmlFor={id}>
      <div className="flex flex-wrap items-center gap-2">
        <Input id={id} name="restSeconds" type="number" inputMode="numeric" min={0} max={600} step={5} value={value} onChange={(e) => setValue(e.target.value)} required className="w-24" />
        {REST_CHIPS.map((sec) => (
          <button
            key={sec}
            type="button"
            onClick={() => setValue(String(sec))}
            aria-pressed={value === String(sec)}
            className={`h-10 rounded-full px-3 text-[13px] font-semibold ${value === String(sec) ? "bg-accent-soft text-accent-bright" : "bg-surface-3 text-muted"}`}
          >
            {sec < 60 ? `${sec}s` : `${sec / 60 === 1 ? "1 min" : sec % 60 === 0 ? `${sec / 60} min` : `${Math.floor(sec / 60)}min${sec % 60}`}`}
          </button>
        ))}
      </div>
    </Field>
  );
}

export function AddPlanItemForm({ planId, options, actions = ATHLETE_ACTIONS }: { planId: string; options: ExerciseOption[]; actions?: PlanItemActions }) {
  const [measure, setMeasure] = useState("reps");
  return (
    <ActionForm action={actions.add} className="space-y-5">
      <input type="hidden" name="planId" value={planId} />
      <ExerciseNameField id="add-exercise" options={options} onMeasure={setMeasure} />
      <SetSchemeEditor key={measure} idPrefix="add" measure={measure} />
      <RestField id="add-rest" defaultValue={60} />
      <Field label="Observações do instrutor (opcional)" htmlFor="add-notes">
        <Textarea id="add-notes" name="notes" rows={2} maxLength={500} placeholder="Ex.: cadência 3-1-1, segurar 2 s no alto, banco a 30°" />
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
  /** Séries uma a uma (repetições e carga de cada série). */
  scheme: SetSchemeEntry[];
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

function PlanItemEditForm({ item, actions, target, swap, options }: { item: PlanItemData; actions: PlanItemActions; target?: SubstituteCandidate; swap?: SwapContext; options: ExerciseOption[] }) {
  const sheet = useSheet();
  return (
    <div className="space-y-5">
      <ActionForm action={actions.update} className="space-y-5">
        <input type="hidden" name="id" value={item.id} />
        <ExerciseNameField id={`name-${item.id}`} options={options} defaultValue={item.exerciseName} />
        <SetSchemeEditor idPrefix={`edit-${item.id}`} initial={item.scheme} measure={item.measure} />
        <RestField id={`rest-${item.id}`} defaultValue={item.restSeconds} />
        <Field label="Observações do instrutor" htmlFor={`notes-${item.id}`}>
          <Textarea id={`notes-${item.id}`} name="notes" defaultValue={item.notes} rows={3} maxLength={500} placeholder="Ex.: cadência 3-1-1, segurar 2 s no alto, banco a 30°" />
        </Field>
        <SubmitButton size="lg" className="w-full">
          Salvar alterações
        </SubmitButton>
      </ActionForm>
      {swap && target && actions.replace && <SwapSection item={item} target={target} swap={swap} replace={actions.replace} />}
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {actions.duplicate && (
          <ActionButton
            action={async () => {
              const result = await actions.duplicate!(item.id);
              if (!result || result.ok) sheet?.close();
              return result;
            }}
            variant="secondary"
          >
            <Copy className="size-3.5" /> Duplicar exercício
          </ActionButton>
        )}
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
  options = [],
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
  /** Sugestões para corrigir o nome do exercício. */
  options?: ExerciseOption[];
}) {
  const details = [describeScheme(item.scheme), item.restSeconds > 0 ? `${item.restSeconds}\u00a0s de descanso` : "sem descanso"].filter(Boolean);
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
          <PlanItemEditForm item={item} actions={actions} target={target} swap={swap} options={options.length > 0 ? options : (swap?.options ?? [])} />
        </SheetButton>
        {info && (
          <SheetButton title={item.exerciseName} ariaLabel={`Como fazer: ${item.exerciseName}`} icon={<Info className="size-4" />} variant="ghost" size="icon-sm">
            <ExerciseInfo exercise={info} />
          </SheetButton>
        )}
        {actions.duplicate && (
          <ActionButton action={() => actions.duplicate!(item.id)} variant="ghost" size="icon-sm" ariaLabel={`Duplicar ${item.exerciseName}`}>
            <Copy className="size-4" />
          </ActionButton>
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
