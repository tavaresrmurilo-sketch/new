"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Segmented, Select, Textarea } from "@/components/ui/field";
import { CATEGORY_LABEL, MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { createExercise } from "../actions";

export function ExerciseForm() {
  return (
    <ActionForm action={createExercise} resetOnSuccess className="space-y-4">
      <Field label="Nome" htmlFor="exf-name">
        <Input id="exf-name" name="name" required minLength={2} maxLength={80} placeholder="Ex.: Salto no caixote lateral" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Grupo" htmlFor="exf-group">
          <Select id="exf-group" name="muscleGroup" defaultValue="pernas">
            {Object.entries(MUSCLE_GROUP_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tipo" htmlFor="exf-cat">
          <Select id="exf-cat" name="category" defaultValue="forca">
            {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Equipamento" htmlFor="exf-eq">
        <Input id="exf-eq" name="equipment" maxLength={80} placeholder="Peso corporal" />
      </Field>
      <div>
        <p className="mb-2 text-[13px] font-semibold text-fg">Registrar por</p>
        <Segmented
          name="measure"
          defaultValue="reps"
          options={[
            { value: "reps", label: "Repetições e carga" },
            { value: "tempo", label: "Tempo (segundos)" },
          ]}
        />
      </div>
      <Field label="Como executar (opcional)" htmlFor="exf-inst">
        <Textarea id="exf-inst" name="instructions" rows={3} maxLength={2000} placeholder="Passo a passo combinado com o instrutor" />
      </Field>
      <Field label="Cuidados (opcional)" htmlFor="exf-safe">
        <Textarea id="exf-safe" name="safetyTips" rows={2} maxLength={1000} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Criar exercício
      </SubmitButton>
    </ActionForm>
  );
}
