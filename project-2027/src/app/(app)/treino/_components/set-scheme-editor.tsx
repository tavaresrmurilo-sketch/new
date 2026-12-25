"use client";

import { Minus, Plus, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { MAX_SETS, type SetSchemeEntry } from "@/lib/training/set-scheme";

type Row = { reps: string; kg: string };

const kgText = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
const toRow = (s: SetSchemeEntry): Row => ({ reps: s.reps, kg: kgText(s.loadKg) });
const toEntry = (r: Row): SetSchemeEntry => {
  const n = Number(r.kg.replace(",", ".").replace(/[^\d.]/g, ""));
  return { reps: r.reps.trim(), loadKg: r.kg.trim() && Number.isFinite(n) && n > 0 ? n : null };
};
const same = (rows: Row[]) => rows.every((r) => r.reps === rows[0]?.reps && r.kg === rows[0]?.kg);

const input =
  "h-11 w-full min-w-0 rounded-xl border border-line bg-surface-2 px-3 text-center text-base font-semibold text-fg placeholder:font-normal placeholder:text-dim focus:border-accent focus:outline-none";

/**
 * Séries do exercício como na ficha da academia: a mesma meta em todas (ex.: 4 × 10 com 20 kg) ou
 * cada série com as suas repetições e carga (ex.: 12/10/8 com 20/22,5/25 kg). Vai no campo
 * oculto "setScheme" (JSON).
 */
export function SetSchemeEditor({ initial, measure = "reps", idPrefix }: { initial?: SetSchemeEntry[]; measure?: string; idPrefix: string }) {
  const start: Row[] = initial && initial.length > 0 ? initial.map(toRow) : Array.from({ length: 3 }, () => ({ reps: measure === "tempo" ? "30s" : "10", kg: "" }));
  const [rows, setRows] = useState<Row[]>(start);
  const [perSet, setPerSet] = useState(!same(start));
  const timed = measure === "tempo";
  const repsLabel = timed ? "Tempo" : "Repetições";

  const setCount = (n: number) => {
    const count = Math.min(MAX_SETS, Math.max(1, n));
    setRows((prev) => Array.from({ length: count }, (_, i) => prev[i] ?? { ...(prev[prev.length - 1] ?? { reps: "10", kg: "" }) }));
  };
  const setAll = (patch: Partial<Row>) => setRows((prev) => prev.map((r) => ({ ...r, ...patch })));
  const setOne = (index: number, patch: Partial<Row>) => setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  return (
    <fieldset className="space-y-3">
      <input type="hidden" name="setScheme" value={JSON.stringify(rows.map(toEntry))} />
      <div className="flex items-center justify-between gap-3">
        <legend className="text-sm font-semibold text-fg">Séries</legend>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-[13px] text-muted">
          <input
            type="checkbox"
            checked={perSet}
            onChange={(e) => {
              setPerSet(e.target.checked);
              if (!e.target.checked) setAll({ reps: rows[0]?.reps ?? "10", kg: rows[0]?.kg ?? "" });
            }}
            className="size-4 accent-[var(--color-accent)]"
          />
          Diferente em cada série
        </label>
      </div>

      {!perSet ? (
        <div className="grid grid-cols-[auto_1fr_1fr] items-end gap-3">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-muted" id={`${idPrefix}-count-label`}>
              Séries
            </span>
            <div className="flex items-center gap-1" role="group" aria-labelledby={`${idPrefix}-count-label`}>
              <button type="button" onClick={() => setCount(rows.length - 1)} disabled={rows.length <= 1} className="flex size-11 items-center justify-center rounded-xl bg-surface-3 text-fg disabled:opacity-40" aria-label="Uma série a menos">
                <Minus className="size-4" />
              </button>
              <span className="num w-8 text-center text-xl font-bold text-fg" aria-live="polite" data-testid={`${idPrefix}-series`}>
                {rows.length}
              </span>
              <button type="button" onClick={() => setCount(rows.length + 1)} disabled={rows.length >= MAX_SETS} className="flex size-11 items-center justify-center rounded-xl bg-surface-3 text-fg disabled:opacity-40" aria-label="Uma série a mais">
                <Plus className="size-4" />
              </button>
            </div>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">{repsLabel}</span>
            <input id={`${idPrefix}-reps`} value={rows[0]?.reps ?? ""} onChange={(e) => setAll({ reps: e.target.value })} required maxLength={20} placeholder={timed ? "30s" : "10"} className={input} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">Carga (kg)</span>
            <input id={`${idPrefix}-kg`} value={rows[0]?.kg ?? ""} onChange={(e) => setAll({ kg: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" maxLength={6} placeholder="—" className={input} />
          </label>
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-[3.5rem_1fr_1fr_2.75rem] gap-2 px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-dim">
            <span>Série</span>
            <span>{repsLabel}</span>
            <span>Carga (kg)</span>
            <span className="sr-only">Remover</span>
          </div>
          <ol className="space-y-1.5">
            {rows.map((row, i) => (
              <li key={i} className="grid grid-cols-[3.5rem_1fr_1fr_2.75rem] items-center gap-2">
                <span className="num text-center text-lg font-bold text-muted">{i + 1}</span>
                <input aria-label={`${repsLabel} da série ${i + 1}`} value={row.reps} onChange={(e) => setOne(i, { reps: e.target.value })} required maxLength={20} className={input} />
                <input
                  aria-label={`Carga da série ${i + 1} (kg)`}
                  value={row.kg}
                  onChange={(e) => setOne(i, { kg: e.target.value.replace(/[^\d.,]/g, "") })}
                  inputMode="decimal"
                  maxLength={6}
                  placeholder="—"
                  className={input}
                />
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                  disabled={rows.length <= 1}
                  className={cn("flex size-11 items-center justify-center rounded-xl text-dim hover:bg-surface-3 hover:text-fg disabled:opacity-30")}
                  aria-label={`Remover a série ${i + 1}`}
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => setCount(rows.length + 1)}
            disabled={rows.length >= MAX_SETS}
            className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-[13px] font-semibold text-accent-bright hover:bg-surface-2 disabled:opacity-40"
          >
            <Plus className="size-4" /> Adicionar série
          </button>
        </div>
      )}
      <p className="text-xs text-dim">{timed ? "Tempo em segundos (ex.: 30s) ou minutos (ex.: 1min)." : "Repetições como na ficha: 10, 8-12, 12/10/8 ou falha."} Carga em branco: sem carga definida.</p>
    </fieldset>
  );
}
