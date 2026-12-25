"use client";

import { useState } from "react";
import { ActionForm, FormError, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";

const EFFORT_LABEL: Record<number, string> = {
  1: "Muito leve",
  2: "Muito leve",
  3: "Leve",
  4: "Leve",
  5: "Moderado",
  6: "Moderado",
  7: "Difícil",
  8: "Difícil",
  9: "Muito difícil",
  10: "Máximo",
};

export type LoadChange = { exerciseId: string; name: string; planned: string; actual: string };

export function FinishSheet({
  sessionId,
  completed,
  total,
  volume,
  open,
  onClose,
  elapsedMin,
  durationPrefill,
  loadChanges,
  action,
}: {
  sessionId: string;
  completed: number;
  total: number;
  volume: number;
  open: boolean;
  onClose: () => void;
  elapsedMin: number;
  /** Treino esquecido: duração sugerida já aberta para conferir (0 = a pessoa informa). */
  durationPrefill: number | null;
  /** Exercícios feitos com carga diferente da ficha: a pessoa escolhe se a ficha passa a usar a de hoje. */
  loadChanges: LoadChange[];
  action: (formData: FormData) => Promise<FormResult | void>;
}) {
  const [effort, setEffort] = useState<number | null>(null);
  const [editDuration, setEditDuration] = useState(false);
  const editing = editDuration || durationPrefill !== null;
  return (
    <Sheet open={open} onClose={onClose} title="Concluir treino" description="Registre como foi o esforço para acompanhar sua recuperação.">
      <ActionForm action={action} className="space-y-5" inlineErrors="aqui">
        <input type="hidden" name="sessionId" value={sessionId} />
        {editing ? (
          <Field label="Duração do treino (minutos)" htmlFor="finish-duration" hint="Só o tempo em que você treinou, sem pausas.">
            <Input
              id="finish-duration"
              name="durationMin"
              type="number"
              inputMode="numeric"
              min={1}
              max={300}
              required
              defaultValue={durationPrefill ? String(durationPrefill) : durationPrefill === 0 ? "" : String(elapsedMin)}
            />
          </Field>
        ) : (
          <p className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-muted">
            <span>
              Duração: <span className="num font-semibold text-fg">≈ {elapsedMin} min</span>, calculada pelo horário das séries
            </span>
            <button type="button" onClick={() => setEditDuration(true)} className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2">
              Corrigir
            </button>
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-dim">Séries feitas</p>
            <p className="num text-2xl font-bold text-fg">
              {completed}
              <span className="text-base text-dim">/{total}</span>
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-dim">Volume</p>
            <p className="num text-2xl font-bold text-fg">{volume > 0 ? `${Math.round(volume).toLocaleString("pt-BR")} kg` : "—"}</p>
          </div>
        </div>
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold text-fg">Esforço percebido (1 a 10)</legend>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <label key={n} className="cursor-pointer">
                <input type="radio" name="perceivedEffort" value={n} required className="peer sr-only" onChange={() => setEffort(n)} />
                <span
                  className={cn(
                    "num flex h-12 items-center justify-center rounded-2xl border border-line bg-surface-2 text-xl font-bold text-muted transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-accent",
                    n >= 9 ? "peer-checked:border-warn-line peer-checked:bg-warn-soft peer-checked:text-warn" : "peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:text-accent-bright",
                  )}
                >
                  {n}
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 min-h-5 text-xs text-muted">{effort ? `${effort} · ${EFFORT_LABEL[effort]}` : "1 = muito leve · 10 = esforço máximo"}</p>
        </fieldset>
        {loadChanges.length > 0 && (
          <fieldset className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
            <legend className="px-1 text-[13px] font-semibold text-fg">Atualizar a ficha com as cargas de hoje? (opcional)</legend>
            <p className="mb-2 text-xs text-muted">Você usou cargas diferentes das da ficha. Sem marcar nada, a ficha continua como está.</p>
            <ul className="space-y-2">
              {loadChanges.map((c) => (
                <li key={c.exerciseId}>
                  <label className="flex min-h-10 cursor-pointer items-start gap-3 text-sm">
                    <input type="checkbox" name="atualizarFicha" value={c.exerciseId} className="mt-1 size-4 accent-[var(--color-accent)]" />
                    <span>
                      <span className="block font-medium text-fg">{c.name}</span>
                      <span className="block text-xs text-muted">
                        Ficha: {c.planned} kg → hoje: {c.actual} kg
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <Field label="Como foi? (opcional)" htmlFor="finish-notes">
          <Textarea id="finish-notes" name="notes" rows={2} maxLength={2000} placeholder="Sensações, ajustes de carga, o que quer lembrar no próximo treino…" />
        </Field>
        {/* Sempre à vista: numa tela pequena, salvar não depende de rolar o painel até o fim. O valor
            negativo desconta o espaço que o painel deixa embaixo (o "sticky" para antes dele). */}
        <div className="sticky -bottom-[calc(1.5rem+env(safe-area-inset-bottom))] -mx-6 -mb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-2 border-t border-line bg-surface px-6 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
          {completed === 0 ? (
            <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">Nenhuma série marcada como feita. Marque as séries ou descarte o treino.</p>
          ) : (
            completed < total && (
              <p className="text-center text-xs text-dim">
                {total - completed === 1 ? "Falta 1 série: sem marcar, ela não entra no histórico." : `Faltam ${total - completed} séries: sem marcar, elas não entram no histórico.`}
              </p>
            )
          )}
          <FormError />
          <SubmitButton size="lg" className="w-full" disabled={completed === 0}>
            Salvar treino
          </SubmitButton>
        </div>
      </ActionForm>
    </Sheet>
  );
}
