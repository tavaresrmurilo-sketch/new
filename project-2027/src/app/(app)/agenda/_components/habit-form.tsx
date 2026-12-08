"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ChipGroup, Field, Input } from "@/components/ui/field";
import { WEEKDAY_OPTIONS } from "@/lib/labels";
import { createHabit, updateHabit } from "../actions";

export function HabitForm({ defaults }: { defaults?: { id: string; name: string; targetDays: number[] } }) {
  const editing = Boolean(defaults);
  return (
    <ActionForm action={editing ? updateHabit : createHabit} className="space-y-4">
      {editing && <input type="hidden" name="id" value={defaults!.id} />}
      <Field label="Hábito" htmlFor="habit-name">
        <Input id="habit-name" name="name" defaultValue={defaults?.name} required maxLength={60} placeholder="Ex.: Alongamento antes de dormir" />
      </Field>
      <Field label="Dias">
        <ChipGroup name="targetDays" size="sm" options={WEEKDAY_OPTIONS} defaultValue={(defaults?.targetDays ?? [0, 1, 2, 3, 4, 5, 6]).map(String)} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        {editing ? "Salvar hábito" : "Criar hábito"}
      </SubmitButton>
    </ActionForm>
  );
}
