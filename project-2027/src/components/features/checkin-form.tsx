"use client";

import { useState } from "react";
import { saveCheckin } from "@/app/(app)/recuperacao/actions";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, ScalePicker, Textarea } from "@/components/ui/field";

export type CheckinDefaults = { energy?: number; soreness?: number; mood?: number; stress?: number; pain?: boolean; painNotes?: string | null; notes?: string | null };

export function CheckinForm({ defaults }: { defaults?: CheckinDefaults | null }) {
  const [pain, setPain] = useState(Boolean(defaults?.pain));
  return (
    <ActionForm action={saveCheckin} className="space-y-5">
      <Field label="Energia">
        <ScalePicker name="energy" defaultValue={defaults?.energy} labels={["Sem energia", "Muita energia"]} />
      </Field>
      <Field label="Dor muscular">
        <ScalePicker name="soreness" defaultValue={defaults?.soreness} labels={["Nenhuma", "Muita"]} />
      </Field>
      <Field label="Humor">
        <ScalePicker name="mood" defaultValue={defaults?.mood} labels={["Ruim", "Ótimo"]} />
      </Field>
      <Field label="Estresse">
        <ScalePicker name="stress" defaultValue={defaults?.stress} labels={["Tranquilo", "Muito estressado"]} />
      </Field>
      <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-line bg-surface-2 p-4">
        <input type="checkbox" name="pain" checked={pain} onChange={(e) => setPain(e.target.checked)} className="tick checked:border-danger checked:bg-danger" />
        <span className="text-[15px] font-medium text-fg">Estou com alguma dor (não é só cansaço muscular)</span>
      </label>
      {pain && (
        <Field label="Onde dói e como começou?" htmlFor="painNotes" hint="Com dor, não treine. Se continuar, procure um profissional de saúde.">
          <Textarea id="painNotes" name="painNotes" defaultValue={defaults?.painNotes ?? ""} rows={2} maxLength={500} />
        </Field>
      )}
      <Field label="Observações (opcional)" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={defaults?.notes ?? ""} rows={2} maxLength={1000} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Salvar check-in
      </SubmitButton>
    </ActionForm>
  );
}
