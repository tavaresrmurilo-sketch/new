"use client";

import { Plus } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Segmented, Textarea } from "@/components/ui/field";
import { addWaterForm, setRestDay } from "../actions";

export function RestDayForm({ date, minDate, defaults }: { date: string; minDate?: string; defaults?: { type: string; notes: string | null } }) {
  return (
    <ActionForm action={setRestDay} className="space-y-5">
      <Field label="Dia" htmlFor="rest-date">
        <Input id="rest-date" name="date" type="date" defaultValue={date} min={minDate} required />
      </Field>
      <Field label="Tipo de descanso">
        <Segmented
          name="type"
          defaultValue={defaults?.type ?? "total"}
          options={[
            { value: "total", label: "Total" },
            { value: "ativo", label: "Ativo" },
          ]}
        />
      </Field>
      <p className="-mt-2 text-xs leading-relaxed text-muted">
        Total: sem treino, foco em sono, alimentação e lazer. Ativo: atividade leve (caminhada, mobilidade, alongamento), sem cansar.
      </p>
      <Field label="Observações (opcional)" htmlFor="rest-notes">
        <Textarea id="rest-notes" name="notes" rows={2} maxLength={300} defaultValue={defaults?.notes ?? ""} placeholder="Ex.: viagem em família, dor nas costas" />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Salvar descanso
      </SubmitButton>
    </ActionForm>
  );
}

export function WaterCustomForm() {
  return (
    <ActionForm action={addWaterForm} resetOnSuccess keepOpen className="flex items-end gap-2">
      <Field label="Outra quantidade (ml)" htmlFor="water-amount" className="flex-1">
        <Input id="water-amount" name="amount" type="number" inputMode="numeric" min={50} max={2000} step={50} required placeholder="Ex.: 750" />
      </Field>
      <SubmitButton variant="secondary" className="h-12">
        <Plus className="size-4" /> Adicionar
      </SubmitButton>
    </ActionForm>
  );
}
