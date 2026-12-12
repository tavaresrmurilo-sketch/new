"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { GOAL_CATEGORIES, PR_CATEGORIES } from "@/lib/labels";
import { createGoal, createRecord, saveJournal, updateGoal, updateGoalProgress } from "../actions";

function Options({ items }: { items: ReadonlyArray<{ value: string; label: string }> }) {
  return (
    <>
      {items.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </>
  );
}

/* -------------------------------- Recordes -------------------------------- */

export function RecordForm({ today }: { today: string }) {
  const [category, setCategory] = useState("forca");
  const unit = category === "forca" ? "kg" : category === "resistencia" ? "min" : category === "mobilidade" ? "cm" : "";
  return (
    <ActionForm action={createRecord} resetOnSuccess className="space-y-4">
      <Field label="Marca" htmlFor="pr-name">
        <Input id="pr-name" name="name" required maxLength={80} placeholder="Ex.: Agachamento, Corrida de 5 km, Prancha" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo" htmlFor="pr-cat">
          <Select id="pr-cat" name="category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <Options items={PR_CATEGORIES} />
          </Select>
        </Field>
        <Field label="Data" htmlFor="pr-date">
          <Input id="pr-date" name="date" type="date" defaultValue={today} max={today} required />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor" htmlFor="pr-value">
          <Input id="pr-value" name="value" inputMode="decimal" required placeholder="Ex.: 40" />
        </Field>
        <Field label="Unidade" htmlFor="pr-unit">
          <Input id="pr-unit" name="unit" key={unit} defaultValue={unit} required maxLength={20} placeholder="kg, min, cm, reps…" />
        </Field>
      </div>
      <Field label="Melhor quando" htmlFor="pr-dir">
        <Select id="pr-dir" name="betterDirection" defaultValue="maior">
          <option value="maior">Maior é melhor</option>
          <option value="menor">Menor é melhor (tempo)</option>
        </Select>
      </Field>
      <Field label="Observações (opcional)" htmlFor="pr-notes">
        <Textarea id="pr-notes" name="notes" rows={2} maxLength={500} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Registrar marca
      </SubmitButton>
    </ActionForm>
  );
}

/* ---------------------------------- Metas --------------------------------- */

export type GoalDefaults = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  targetValue: number | null;
  currentValue: number | null;
  unit: string | null;
  targetDate: string | null;
};

const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v).replace(".", ","));

export function GoalForm({ defaults }: { defaults?: GoalDefaults }) {
  return (
    <ActionForm action={defaults ? updateGoal : createGoal} resetOnSuccess={!defaults} className="space-y-4">
      {defaults && <input type="hidden" name="id" value={defaults.id} />}
      <Field label="Meta" htmlFor={`gf-title-${defaults?.id ?? "new"}`}>
        <Input id={`gf-title-${defaults?.id ?? "new"}`} name="title" defaultValue={defaults?.title} required maxLength={120} placeholder="Ex.: Correr 5 km sem parar" />
      </Field>
      <Field label="Detalhes (opcional)" htmlFor={`gf-desc-${defaults?.id ?? "new"}`}>
        <Textarea id={`gf-desc-${defaults?.id ?? "new"}`} name="description" defaultValue={defaults?.description ?? ""} rows={2} maxLength={1000} placeholder="Por que ela importa e como chegar lá" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo" htmlFor={`gf-cat-${defaults?.id ?? "new"}`}>
          <Select id={`gf-cat-${defaults?.id ?? "new"}`} name="category" defaultValue={defaults?.category ?? "saude"}>
            <Options items={GOAL_CATEGORIES} />
          </Select>
        </Field>
        <Field label="Prazo (opcional)" htmlFor={`gf-date-${defaults?.id ?? "new"}`}>
          <Input id={`gf-date-${defaults?.id ?? "new"}`} name="targetDate" type="date" defaultValue={defaults?.targetDate ?? ""} />
        </Field>
      </div>
      <p className="text-xs text-dim">Meta mensurável? Informe o valor atual, o alvo e a unidade para acompanhar o progresso.</p>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Atual" htmlFor={`gf-cur-${defaults?.id ?? "new"}`}>
          <Input id={`gf-cur-${defaults?.id ?? "new"}`} name="currentValue" inputMode="decimal" defaultValue={num(defaults?.currentValue)} />
        </Field>
        <Field label="Alvo" htmlFor={`gf-target-${defaults?.id ?? "new"}`}>
          <Input id={`gf-target-${defaults?.id ?? "new"}`} name="targetValue" inputMode="decimal" defaultValue={num(defaults?.targetValue)} />
        </Field>
        <Field label="Unidade" htmlFor={`gf-unit-${defaults?.id ?? "new"}`}>
          <Input id={`gf-unit-${defaults?.id ?? "new"}`} name="unit" defaultValue={defaults?.unit ?? ""} maxLength={20} placeholder="km, dias, copos…" />
        </Field>
      </div>
      <SubmitButton size="lg" className="w-full">
        {defaults ? "Salvar meta" : "Criar meta"}
      </SubmitButton>
    </ActionForm>
  );
}

export function GoalProgressForm({ id, currentValue, unit }: { id: string; currentValue: number | null; unit: string | null }) {
  return (
    <ActionForm action={updateGoalProgress} keepOpen className="flex items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <Field label={`Valor atual${unit ? ` (${unit})` : ""}`} htmlFor={`gp-${id}`} className="flex-1">
        <Input id={`gp-${id}`} name="currentValue" inputMode="decimal" defaultValue={num(currentValue)} className="h-10" />
      </Field>
      <SubmitButton variant="secondary" size="sm" className="h-10">
        Atualizar
      </SubmitButton>
    </ActionForm>
  );
}

/* --------------------------------- Diário --------------------------------- */

export type JournalDefaults = { id: string; date: string; title: string | null; content: string; mood: number | null; energy: number | null; tags: string[] };

function MiniScale({ name, defaultValue, label, hint }: { name: string; defaultValue: number | null; label: string; hint: [string, string] }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-semibold text-fg">{label}</legend>
      <div className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer">
            <input type="radio" name={name} value={n} defaultChecked={defaultValue === n} className="peer sr-only" />
            <span className="num flex h-10 items-center justify-center rounded-xl border border-line bg-surface-2 text-lg font-bold text-muted peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:text-accent-bright peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
              {n}
            </span>
          </label>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10.5px] text-dim">
        <span>{hint[0]}</span>
        <span>{hint[1]}</span>
      </div>
    </fieldset>
  );
}

export function JournalForm({ defaults, today }: { defaults?: JournalDefaults; today: string }) {
  const k = defaults?.id ?? "new";
  return (
    <ActionForm action={saveJournal} resetOnSuccess={!defaults} className="space-y-4">
      {defaults && <input type="hidden" name="id" value={defaults.id} />}
      <div className="grid grid-cols-[9.5rem_1fr] gap-3">
        <Field label="Data" htmlFor={`jf-date-${k}`}>
          <Input id={`jf-date-${k}`} name="date" type="date" defaultValue={defaults?.date ?? today} max={today} required />
        </Field>
        <Field label="Título (opcional)" htmlFor={`jf-title-${k}`}>
          <Input id={`jf-title-${k}`} name="title" defaultValue={defaults?.title ?? ""} maxLength={120} placeholder="Ex.: Primeira semana completa" />
        </Field>
      </div>
      <Field label="Como foi?" htmlFor={`jf-content-${k}`}>
        <Textarea
          id={`jf-content-${k}`}
          name="content"
          defaultValue={defaults?.content}
          rows={6}
          required
          maxLength={5000}
          placeholder="Como se sentiu, o que fez pela sua saúde hoje, o que aprendeu e o que quer melhorar amanhã."
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MiniScale name="mood" label="Humor" defaultValue={defaults?.mood ?? null} hint={["Pra baixo", "Ótimo"]} />
        <MiniScale name="energy" label="Energia" defaultValue={defaults?.energy ?? null} hint={["Sem energia", "Elétrico"]} />
      </div>
      <Field label="Etiquetas (opcional)" htmlFor={`jf-tags-${k}`} hint="Separe por vírgula. Ex.: treino, alimentação, sono, conquista">
        <Input id={`jf-tags-${k}`} name="tags" defaultValue={defaults?.tags.join(", ") ?? ""} maxLength={200} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        {defaults ? "Salvar alterações" : "Salvar no diário"}
      </SubmitButton>
    </ActionForm>
  );
}
