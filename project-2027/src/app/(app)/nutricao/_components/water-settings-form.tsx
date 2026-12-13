"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { saveWaterSettings } from "@/app/(app)/recuperacao/actions";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { CONTAINER_ML, MAX_CONTAINERS, type WaterContainer } from "@/lib/hydration";

/** Meta diária (faixa segura para a idade) e recipientes do registro rápido. */
export function WaterSettingsForm({ goal, containers, range }: { goal: number; containers: WaterContainer[]; range: { min: number; max: number } }) {
  const [rows, setRows] = useState(() => containers.map((c, i) => ({ id: i, label: c.label, ml: String(c.ml) })));
  const [nextId, setNextId] = useState(containers.length);
  return (
    <ActionForm action={saveWaterSettings} keepOpen className="space-y-5">
      <Field label="Meta diária (ml)" htmlFor="water-goal" hint={`Entre ${range.min.toLocaleString("pt-BR")} e ${range.max.toLocaleString("pt-BR")} ml. Em dias quentes ou de treino, beba um pouco mais; acima disso, só com orientação profissional.`}>
        <Input id="water-goal" name="goal" type="number" inputMode="numeric" min={range.min} max={range.max} step={100} defaultValue={Math.min(range.max, Math.max(range.min, goal))} required />
      </Field>
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-fg">Recipientes do registro rápido</legend>
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-2">
              <Input
                name="label"
                aria-label="Nome do recipiente"
                value={row.label}
                maxLength={20}
                onChange={(e) => setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, label: e.target.value } : r)))}
                className="flex-1"
                required
              />
              <Input
                name="ml"
                aria-label={`Mililitros de ${row.label || "recipiente"}`}
                type="number"
                inputMode="numeric"
                min={CONTAINER_ML.min}
                max={CONTAINER_ML.max}
                step={10}
                value={row.ml}
                onChange={(e) => setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ml: e.target.value } : r)))}
                className="w-24 text-center"
                required
              />
              <span className="text-xs text-dim">ml</span>
              <button
                type="button"
                onClick={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
                disabled={rows.length <= 1}
                className={buttonClasses("ghost", "icon-sm")}
                aria-label={`Remover ${row.label || "recipiente"}`}
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        {rows.length < MAX_CONTAINERS && (
          <button
            type="button"
            onClick={() => {
              setRows((prev) => [...prev, { id: nextId, label: "", ml: "" }]);
              setNextId((n) => n + 1);
            }}
            className="mt-1 inline-flex min-h-10 items-center gap-1.5 text-[13px] font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright"
          >
            <Plus className="size-3.5" /> Adicionar recipiente
          </button>
        )}
      </fieldset>
      <SubmitButton>Salvar hidratação</SubmitButton>
    </ActionForm>
  );
}
