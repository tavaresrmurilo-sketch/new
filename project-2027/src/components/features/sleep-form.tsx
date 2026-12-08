"use client";

import { saveSleep } from "@/app/(app)/recuperacao/actions";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, ScalePicker, Textarea } from "@/components/ui/field";

export function SleepForm({
  date,
  maxDate,
  defaults,
}: {
  date: string;
  maxDate: string;
  defaults?: { bedtime?: string; wakeTime?: string; quality?: number; notes?: string | null };
}) {
  return (
    <ActionForm action={saveSleep} className="space-y-5">
      <Field label="Manhã em que acordou" htmlFor="sleep-date">
        <Input id="sleep-date" name="date" type="date" defaultValue={date} max={maxDate} required />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Dormiu às" htmlFor="bedtime">
          <Input id="bedtime" name="bedtime" type="time" defaultValue={defaults?.bedtime} required />
        </Field>
        <Field label="Acordou às" htmlFor="wakeTime">
          <Input id="wakeTime" name="wakeTime" type="time" defaultValue={defaults?.wakeTime} required />
        </Field>
      </div>
      <Field label="Qualidade do sono">
        <ScalePicker name="quality" defaultValue={defaults?.quality ?? null} labels={["Muito ruim", "Excelente"]} />
      </Field>
      <Field label="Observações (opcional)" htmlFor="sleep-notes">
        <Textarea id="sleep-notes" name="notes" rows={2} maxLength={500} defaultValue={defaults?.notes ?? ""} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Salvar sono
      </SubmitButton>
    </ActionForm>
  );
}
