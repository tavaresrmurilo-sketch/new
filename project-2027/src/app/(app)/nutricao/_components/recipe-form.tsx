"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ChipGroup, Field, Input, Textarea } from "@/components/ui/field";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { createRecipe } from "../actions";

export function RecipeForm() {
  return (
    <ActionForm action={createRecipe} className="space-y-4">
      <Field label="Nome da receita" htmlFor="rf-title">
        <Input id="rf-title" name="title" required minLength={3} maxLength={80} placeholder="Ex.: Crepioca da vó" />
      </Field>
      <Field label="Descrição (opcional)" htmlFor="rf-desc">
        <Input id="rf-desc" name="description" maxLength={300} />
      </Field>
      <div>
        <p className="mb-2 text-[13px] font-semibold text-fg">Serve para</p>
        <ChipGroup name="slots" type="checkbox" options={MEAL_SLOTS.map((s) => ({ value: s, label: SLOT_LABEL[s] }))} defaultValue={["lanche_tarde"]} size="sm" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Preparo (min)" htmlFor="rf-prep">
          <Input id="rf-prep" name="prepMinutes" type="number" inputMode="numeric" min={1} max={240} defaultValue={15} required />
        </Field>
        <Field label="Porções" htmlFor="rf-serv">
          <Input id="rf-serv" name="servings" type="number" inputMode="numeric" min={1} max={12} defaultValue={1} required />
        </Field>
      </div>
      <Field label="Ingredientes" htmlFor="rf-ing" hint='Um por linha. Use " - " para a quantidade e "(opcional)" quando for opcional.'>
        <Textarea id="rf-ing" name="ingredients" rows={5} required maxLength={3000} placeholder={"Ovos - 2 unidades\nTapioca - 2 colheres de sopa\nQueijo - 1 fatia (opcional)"} />
      </Field>
      <Field label="Modo de preparo" htmlFor="rf-steps" hint="Um passo por linha.">
        <Textarea id="rf-steps" name="steps" rows={5} required maxLength={5000} placeholder={"Misture os ovos com a tapioca.\nDespeje na frigideira quente e doure dos dois lados."} />
      </Field>
      <Field label="Dicas (opcional)" htmlFor="rf-tips">
        <Textarea id="rf-tips" name="tips" rows={2} maxLength={500} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Salvar receita
      </SubmitButton>
    </ActionForm>
  );
}
