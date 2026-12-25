"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ChipGroup, Field, Input } from "@/components/ui/field";
import type { MealTimes } from "@/lib/db/schema";
import { WEEKDAY_OPTIONS } from "@/lib/labels";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { updateRoutine } from "../actions";

export function RoutineForm({
  defaults,
}: {
  defaults: { wakeTime: string; sleepTime: string; gymTime: string; gymDurationMin: number; gymDays: number[]; mealTimes: MealTimes };
}) {
  return (
    <ActionForm action={updateRoutine} className="space-y-6">
      <div>
        <p className="group-title mb-3">Sono</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Acordar" htmlFor="r-wake">
            <Input id="r-wake" name="wakeTime" type="time" defaultValue={defaults.wakeTime} required />
          </Field>
          <Field label="Dormir" htmlFor="r-sleep">
            <Input id="r-sleep" name="sleepTime" type="time" defaultValue={defaults.sleepTime} required />
          </Field>
        </div>
      </div>
      <div>
        <p className="group-title mb-3">Treino</p>
        <Field label="Dias">
          <ChipGroup name="gymDays" week options={WEEKDAY_OPTIONS} defaultValue={defaults.gymDays.map(String)} />
        </Field>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Horário" htmlFor="r-gym">
            <Input id="r-gym" name="gymTime" type="time" defaultValue={defaults.gymTime} required />
          </Field>
          <Field label="Duração (min)" htmlFor="r-dur">
            <Input id="r-dur" name="gymDurationMin" type="number" inputMode="numeric" min={20} max={240} defaultValue={defaults.gymDurationMin} required />
          </Field>
        </div>
      </div>
      <div>
        <p className="group-title mb-1">Refeições</p>
        <p className="mb-3 text-xs text-dim">Pré e pós-treino aparecem só nos dias de treino e acompanham o horário dele, se você não escolher outro.</p>
        <ul className="divide-y divide-line rounded-2xl border border-line-strong">
          {MEAL_SLOTS.map((slot) => (
            <li key={slot} className="flex items-center gap-3 px-4 py-2.5">
              <input
                id={`meal_${slot}_on`}
                type="checkbox"
                name={`meal_${slot}_on`}
                defaultChecked={defaults.mealTimes[slot]?.enabled}
                className="tick"
              />
              <label htmlFor={`meal_${slot}_on`} className="num min-w-0 flex-1 text-base text-fg">
                {SLOT_LABEL[slot]}
              </label>
              <input
                type="time"
                name={`meal_${slot}`}
                defaultValue={defaults.mealTimes[slot]?.time}
                required
                aria-label={`Horário: ${SLOT_LABEL[slot]}`}
                className="num h-10 min-w-24 shrink-0 rounded-xl border border-line-strong bg-surface px-3 text-base text-fg focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
              />
            </li>
          ))}
        </ul>
      </div>
      <SubmitButton size="lg" className="w-full sm:w-auto">
        Salvar rotina
      </SubmitButton>
    </ActionForm>
  );
}
