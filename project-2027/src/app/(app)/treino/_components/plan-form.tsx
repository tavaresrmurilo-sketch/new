"use client";

import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { ChipGroup, Field, Input, Textarea } from "@/components/ui/field";
import { WEEKDAY_OPTIONS } from "@/lib/labels";
import { createPlan, updatePlan } from "../actions";
import { PLAN_COLOR_OPTIONS, planColor } from "./plan-color";

export type PlanDefaults = { id?: string; name?: string; focus?: string; notes?: string; weekdays?: number[]; color?: string; reminderTime?: string | null };

/** Formulário de ficha. `action` substitui a ação padrão da pessoa (usado no link do profissional). */
export function PlanForm({ defaults, action }: { defaults?: PlanDefaults; action?: (formData: FormData) => Promise<FormResult | void> }) {
  const editing = Boolean(defaults?.id);
  return (
    <ActionForm action={action ?? (editing ? updatePlan : createPlan)} className="space-y-4">
      {editing && <input type="hidden" name="id" value={defaults!.id} />}
      <Field label="Nome da ficha" htmlFor="plan-name" hint="Como na sua academia: Treino A, B, C... ou o nome que preferir.">
        <Input id="plan-name" name="name" defaultValue={defaults?.name} required maxLength={80} placeholder="Ex.: Treino A — Peito e tríceps" />
      </Field>
      <Field label="Foco (opcional)" htmlFor="plan-focus">
        <Input id="plan-focus" name="focus" defaultValue={defaults?.focus} maxLength={160} placeholder="Ex.: Peito, ombros e tríceps" />
      </Field>
      <Field label="Dias da semana" hint="Em quais dias esta ficha é feita. Os lembretes de academia seguem os dias das suas fichas.">
        <ChipGroup name="weekdays" size="sm" options={WEEKDAY_OPTIONS} defaultValue={(defaults?.weekdays ?? []).map(String)} />
      </Field>
      <Field label="Horário do treino (opcional)" htmlFor="plan-time" hint="Usado no lembrete desta ficha. Em branco: o horário de academia dos seus ajustes.">
        <Input id="plan-time" name="reminderTime" type="time" defaultValue={defaults?.reminderTime ?? ""} className="w-36" />
      </Field>
      <Field label="Cor">
        <div className="flex flex-wrap gap-2">
          {PLAN_COLOR_OPTIONS.map((c) => (
            <label key={c.value} className="cursor-pointer" title={c.label}>
              <input type="radio" name="color" value={c.value} defaultChecked={(defaults?.color ?? "blue") === c.value} className="peer sr-only" />
              <span className="flex size-9 items-center justify-center rounded-full border-2 border-transparent peer-checked:border-fg/80 peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                <span className="size-6 rounded-full" style={{ background: planColor(c.value) }} />
              </span>
              <span className="sr-only">{c.label}</span>
            </label>
          ))}
        </div>
      </Field>
      <Field label="Observações e orientações (opcional)" htmlFor="plan-notes">
        <Textarea id="plan-notes" name="notes" defaultValue={defaults?.notes} rows={4} maxLength={3000} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        {editing ? "Salvar ficha" : "Criar ficha"}
      </SubmitButton>
    </ActionForm>
  );
}
