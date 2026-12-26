"use client";

import { Check, Hourglass, Minus, Plus, RotateCcw } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { durationFromText, durationText, formatSeconds, targetOf } from "@/lib/training/completion";
import { kgText, loadStep, repeatOffer, stepLoad, stepReps, stepSeconds, type DoneSet } from "@/lib/training/live";
import { invalidOf, numberOf, numberText, plannedLabel, setGrid, type Entry, type LoggerSet, type Unit } from "./set-values";

/** Contagem na tela para séries curtas (prancha, isometria). Para 20 min de esteira, o aparelho já conta. */
const MAX_HOLD_SECONDS = 600;

/** Uma série: meta da ficha, o que a pessoa fez e o botão de marcar. A série da vez ganha os ajustes rápidos. */
export function SetRow({
  measure,
  set,
  entry,
  timed,
  unit,
  now,
  last,
  holding,
  minor,
  onLoad,
  onValue,
  onBlur,
  onToggle,
  onHold,
}: {
  measure: string;
  set: LoggerSet;
  entry: Entry;
  timed: boolean;
  unit: Unit;
  /** É a série da vez. */
  now: boolean;
  /** A mesma série na última vez em que a pessoa fez o exercício. */
  last: DoneSet | null;
  /** A contagem desta série está em andamento. */
  holding: boolean;
  minor: boolean;
  onLoad: (value: string) => void;
  onValue: (field: "reps" | "duration", value: string) => void;
  onBlur: () => void;
  onToggle: () => void;
  onHold: (seconds: number) => void;
}) {
  const { values, completed: done } = entry;
  const bad = invalidOf(values, unit);
  const target = targetOf(measure, set.targetReps);
  const targetSec = target.field === "tempo" ? target.seconds : null;
  const n = set.setNumber;
  const load = numberOf(values.loadKg);
  const seconds = durationFromText(values.duration, unit) ?? targetSec;
  const reps = numberOf(values.reps) ?? (target.field === "reps" ? target.value : null);
  const repeat = timed ? null : repeatOffer(last?.loadKg, load, minor);
  const stepText = (direction: 1 | -1) => kgText(loadStep(load, direction));

  return (
    <li
      id={`serie-${set.id}`}
      className={cn(
        "scroll-mb-[calc(13rem+env(safe-area-inset-bottom))] scroll-mt-[calc(6.5rem+env(safe-area-inset-top))] rounded-2xl p-1 transition-colors",
        done ? "bg-accent-soft" : now ? "bg-surface-2 ring-1 ring-accent-line" : "bg-transparent",
      )}
    >
      <div className={cn("grid items-center gap-2", setGrid(timed))}>
        <span className={cn("num text-center text-lg font-bold", done || now ? "text-accent-bright" : "text-muted")}>{n}</span>
        <span className="text-center text-xs leading-tight text-muted" aria-label={`Planejado na ficha para a série ${n}: ${plannedLabel(set, timed)}`}>
          {timed ? (
            (set.targetReps ?? "—")
          ) : (
            <>
              <span className="block font-semibold text-fg">{set.targetLoadKg ? kgText(set.targetLoadKg) : "—"}</span>
              <span className="block">× {set.targetReps ?? "—"}</span>
            </>
          )}
        </span>
        {timed ? (
          <SetInput
            id={`dur-${set.id}`}
            label={`${unit === "min" ? "Minutos" : "Segundos"} da série ${n}`}
            value={values.duration}
            placeholder={targetSec ? durationText(targetSec, unit) : unit}
            onChange={(v) => onValue("duration", v)}
            onBlur={onBlur}
            done={done}
            invalid={bad.duration}
          />
        ) : (
          <>
            <SetInput id={`load-${set.id}`} label={`Carga da série ${n}`} value={values.loadKg} placeholder="—" onChange={onLoad} onBlur={onBlur} done={done} invalid={bad.loadKg} />
            <SetInput id={`reps-${set.id}`} label={`Repetições da série ${n}`} value={values.reps} placeholder={set.targetReps ?? "reps"} numeric onChange={(v) => onValue("reps", v)} onBlur={onBlur} done={done} invalid={bad.reps} />
          </>
        )}
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={done}
          aria-label={done ? `Desmarcar série ${n}` : `Marcar série ${n} como feita`}
          className={cn(
            "mx-auto flex size-11 items-center justify-center rounded-2xl border transition-all active:scale-90",
            done ? "border-go-fill bg-go-fill text-white" : now ? "border-accent-line bg-accent-soft text-accent-bright" : "border-line-strong bg-surface text-dim hover:text-fg",
          )}
        >
          <Check key={done ? "feita" : "aberta"} className={cn("size-5", done && "check-pop")} strokeWidth={done || now ? 3 : 2} />
        </button>
      </div>

      {now && !done && (
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {timed ? (
            <>
              <Stepper
                label="Tempo"
                less={`Menos ${unit === "min" ? "1 minuto" : "5 segundos"} na série ${n}`}
                more={`Mais ${unit === "min" ? "1 minuto" : "5 segundos"} na série ${n}`}
                onStep={(d) => onValue("duration", durationText(stepSeconds(seconds, unit, d), unit))}
              />
              {unit === "s" && seconds !== null && seconds <= MAX_HOLD_SECONDS && (
                <button type="button" onClick={() => onHold(seconds)} disabled={holding} className={buttonClasses("soft", "sm", "h-11 px-2")}>
                  <Hourglass className="size-4" aria-hidden /> {holding ? "Contando…" : `Contar ${formatSeconds(seconds)}`}
                </button>
              )}
            </>
          ) : (
            <>
              <Stepper label="Carga" less={`Menos ${stepText(-1)} na série ${n}`} more={`Mais ${stepText(1)} na série ${n}`} onStep={(d) => onLoad(numberText(stepLoad(load, d)))} />
              <Stepper label="Reps" less={`Menos 1 repetição na série ${n}`} more={`Mais 1 repetição na série ${n}`} onStep={(d) => onValue("reps", String(stepReps(reps, d)))} />
              {repeat !== null && (
                <button type="button" onClick={() => onLoad(numberText(repeat))} className={buttonClasses("soft", "sm", "col-span-2 h-11")}>
                  <RotateCcw className="size-4" aria-hidden /> Repetir {kgText(repeat)} da última vez
                </button>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** − e +, para ajustar sem abrir o teclado. */
function Stepper({ label, less, more, onStep }: { label: string; less: string; more: string; onStep: (direction: 1 | -1) => void }) {
  const button = "flex size-11 shrink-0 items-center justify-center rounded-xl text-fg transition-colors hover:bg-surface-4 active:bg-surface-4";
  return (
    <div className="flex items-center justify-between rounded-xl bg-surface-3">
      <button type="button" onClick={() => onStep(-1)} aria-label={less} className={button}>
        <Minus className="size-4.5" aria-hidden />
      </button>
      <span className="text-xs font-semibold text-muted" aria-hidden>
        {label}
      </span>
      <button type="button" onClick={() => onStep(1)} aria-label={more} className={button}>
        <Plus className="size-4.5" aria-hidden />
      </button>
    </div>
  );
}

function SetInput({
  id,
  label,
  value,
  placeholder,
  numeric = false,
  onChange,
  onBlur,
  done,
  invalid = false,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  numeric?: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
  done: boolean;
  /** Fora do limite (ex.: 900 repetições): não é enviado até ser corrigido. */
  invalid?: boolean;
}) {
  return (
    <input
      id={id}
      aria-label={label}
      aria-invalid={invalid || undefined}
      value={value}
      placeholder={placeholder}
      inputMode={numeric ? "numeric" : "decimal"}
      autoComplete="off"
      enterKeyHint="done"
      maxLength={6}
      onChange={(e) => onChange(numeric ? e.target.value.replace(/[^\d]/g, "") : e.target.value.replace(/[^\d.,]/g, ""))}
      onBlur={onBlur}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        // "Ok" do teclado: fecha o teclado e salva.
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className={cn(
        "num h-11 w-full min-w-0 rounded-xl border bg-surface text-center text-lg font-semibold text-fg placeholder:text-[15px] placeholder:font-medium placeholder:text-dim focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line",
        invalid ? "border-danger bg-danger-soft" : done ? "border-transparent bg-transparent" : "border-line-strong",
      )}
    />
  );
}
