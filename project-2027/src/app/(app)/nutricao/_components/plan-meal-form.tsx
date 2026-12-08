"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import type { MealSlot } from "@/lib/db/schema";
import { SLOT_LABEL } from "@/lib/nutrition/slots";
import { planMeal } from "../actions";

/** Planeja uma receita (ou algo livre) para um dia e refeição; com status "feita" registra o que comeu. */
export function PlanMealForm({
  date,
  slot,
  slots,
  recipeId,
  recipeTitle,
  minDate,
  maxDate,
  mode = "planejada",
}: {
  date: string;
  slot: MealSlot;
  slots: MealSlot[];
  recipeId?: string;
  recipeTitle?: string;
  minDate: string;
  maxDate: string;
  mode?: "planejada" | "feita";
}) {
  return (
    <ActionForm action={planMeal} className="space-y-4">
      <input type="hidden" name="status" value={mode} />
      {recipeId && <input type="hidden" name="recipeId" value={recipeId} />}
      {recipeTitle && (
        <p className="rounded-2xl border border-line bg-surface-2 px-4 py-3 text-[15px] font-semibold text-fg">{recipeTitle}</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Dia" htmlFor="plan-date">
          <Input id="plan-date" name="date" type="date" defaultValue={date} min={minDate} max={maxDate} required />
        </Field>
        <Field label="Refeição" htmlFor="plan-slot">
          <Select id="plan-slot" name="slot" defaultValue={slot}>
            {slots.map((s) => (
              <option key={s} value={s}>
                {SLOT_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {!recipeId && (
        <Field label={mode === "feita" ? "O que você comeu" : "O que vai comer"} htmlFor="plan-title">
          <Input id="plan-title" name="title" required maxLength={120} placeholder="Ex.: Arroz, feijão, frango grelhado e salada" />
        </Field>
      )}
      <Field label="Observação (opcional)" htmlFor="plan-notes">
        <Textarea id="plan-notes" name="notes" rows={2} maxLength={500} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        {mode === "feita" ? "Registrar refeição" : "Planejar"}
      </SubmitButton>
    </ActionForm>
  );
}
