"use client";

import { AlertTriangle, Check, ChevronDown, Copy, Pencil, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { matchExercise, type MatchCandidate } from "@/lib/training/exercise-match";
import { DEFAULT_REST, isPending, schemeOfDraft, type Check as Situation, type DraftExercise } from "@/lib/training/sheet-draft";
import type { Field } from "@/lib/training/sheet-review";
import { describeScheme } from "@/lib/training/set-scheme";
import { PhotoStrip, type Picture } from "./photo-strip";

export const fieldClass = "h-11 w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line";

export type CardActions = {
  /** Muda os valores; a dúvida do campo mudado fica resolvida. */
  change: (key: string, patch: Partial<DraftExercise>, field?: Field) => void;
  confirm: (key: string) => void;
  remove: (key: string) => void;
  join: (key: string) => void;
  keepTwice: (key: string) => void;
  move: (key: string, sheet: string) => void;
  toggle: (key: string, open: boolean) => void;
};

const minutes = (seconds: number) =>
  (seconds < 60 || seconds === 90 ? `${seconds} s` : seconds % 60 === 0 ? `${seconds / 60} min` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`).replaceAll(" ", "\u00a0");
const restText = (rest: string) => (rest === "" ? `descanso ${minutes(DEFAULT_REST)} (padrão)` : rest === "0" ? "sem descanso" : `descanso ${minutes(Number(rest))}`);

/** Um exercício da ficha importada: resumido numa linha; aberto, com todos os campos para corrigir. */
export function ExerciseCard({
  exercise,
  index,
  sheet,
  others,
  situation,
  joinable,
  open,
  read,
  picture,
  library,
  actions,
}: {
  exercise: DraftExercise;
  index: number;
  sheet: { name: string; count: number };
  others: Array<{ key: string; name: string }>;
  situation: Situation;
  joinable: boolean;
  open: boolean;
  /** Veio de uma leitura (texto, foto ou PDF), e não digitado do zero. */
  read: boolean;
  picture: Picture | null;
  library: MatchCandidate[];
  actions: CardActions;
}) {
  const { key, name } = exercise;
  const pending = isPending(situation);
  const doubts = situation.kind === "duvida" || situation.kind === "repetido" ? situation.doubts : [];
  const doubtful = (field: Field) => doubts.some((d) => d.field === field) && "border-warn-line bg-warn-soft";
  const match = useMemo(() => (open && name.trim().length >= 3 ? matchExercise(name, library) : null), [open, name, library]);
  const known = name.trim().length < 3 ? "" : match ? `Com demonstração (${match.name})` : "Exercício novo, com o nome da sua ficha";
  const label = name.trim() || `exercício ${index + 1}`;
  const change = (patch: Partial<DraftExercise>, field?: Field) => actions.change(key, patch, field);

  return (
    <li id={`exercicio-${key}`} className={cn("scroll-mt-24 rounded-2xl border bg-surface-2/60", pending ? "border-warn-line" : "border-line")}>
      <button type="button" aria-expanded={open} onClick={() => actions.toggle(key, !open)} className="flex w-full items-start gap-2.5 rounded-2xl p-3 text-left hover:bg-surface-3/50">
        <span className="num mt-0.5 w-6 shrink-0 text-center text-sm font-bold text-muted">{index + 1}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-snug text-fg">{name.trim() || "Sem nome"}</span>
          <span className="mt-0.5 block text-[13px] text-muted">
            {describeScheme(schemeOfDraft(exercise))} · {restText(exercise.rest)}
          </span>
          {exercise.notes && <span className="mt-0.5 line-clamp-2 text-xs text-dim">{exercise.notes}</span>}
        </span>
        {read && (
          <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full", pending ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok")}>
            {pending ? <AlertTriangle className="size-3.5" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
            <span className="sr-only">{pending ? "Confira" : situation.kind === "conferido" ? "Conferido por você" : "Leitura segura"}</span>
          </span>
        )}
        <ChevronDown className={cn("mt-1 size-4 shrink-0 text-dim transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {pending && (
        <div className="space-y-2.5 px-3 pb-3">
          {situation.kind === "repetido" && (
            <p className="flex gap-2 text-[13px] text-warn">
              <Copy className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Repetido: já é o nº {situation.of + 1} desta ficha.
            </p>
          )}
          {doubts.map((d) => (
            <p key={d.text} className="flex gap-2 text-[13px] text-warn">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {d.text}
            </p>
          ))}
          {picture && exercise.strip && <PhotoStrip picture={picture} strip={exercise.strip} doubts={doubts} name={label} />}
          <div className="flex flex-wrap gap-2">
            {situation.kind === "repetido" ? (
              <>
                {joinable && (
                  <button type="button" onClick={() => actions.join(key)} className={buttonClasses("secondary", "sm", "min-h-10")}>
                    Juntar as séries
                  </button>
                )}
                <button type="button" onClick={() => actions.remove(key)} className={buttonClasses("secondary", "sm", "min-h-10")}>
                  Remover este
                </button>
                <button type="button" onClick={() => actions.keepTwice(key)} className={buttonClasses("ghost", "sm", "min-h-10")}>
                  É assim mesmo
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => actions.confirm(key)} className={buttonClasses("secondary", "sm", "min-h-10")} aria-label={`Está certo: ${label}`}>
                  <Check className="size-4" aria-hidden /> Está certo
                </button>
                {!open && (
                  <button type="button" onClick={() => actions.toggle(key, true)} className={buttonClasses("ghost", "sm", "min-h-10")} aria-label={`Corrigir ${label}`}>
                    <Pencil className="size-3.5" aria-hidden /> Corrigir
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {open && (
        <div className="space-y-2.5 border-t border-line px-3 pb-3 pt-3">
          {!pending && picture && exercise.strip && <PhotoStrip picture={picture} strip={exercise.strip} doubts={[]} name={label} />}
          <input
            aria-label={`Exercício ${index + 1} da ${sheet.name}`}
            value={name}
            onChange={(e) => change({ name: e.target.value }, "nome")}
            placeholder="Nome do exercício, como na ficha"
            maxLength={80}
            className={cn(fieldClass, "font-semibold", doubtful("nome"))}
          />
          {known && <p className="text-xs text-dim">{known}</p>}
          {/* Celular: 2 colunas (cargas e repetições por série, como "20/22,5/25", precisam de espaço); telas maiores: 4. */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[4.5rem_1fr_1fr_5.5rem]">
            <label className="min-w-0">
              <span className="mb-1 block text-xs text-muted">Séries</span>
              <input
                value={exercise.sets}
                onChange={(e) => change({ sets: e.target.value.replace(/\D/g, "").slice(0, 2) }, "series")}
                inputMode="numeric"
                className={cn(fieldClass, "text-center", doubtful("series"))}
                aria-label={`Séries de ${label}`}
              />
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs text-muted">Repetições</span>
              <input
                value={exercise.reps}
                onChange={(e) => change({ reps: e.target.value }, "series")}
                placeholder="10 ou 12/10/8"
                maxLength={60}
                className={cn(fieldClass, "text-center", doubtful("series"))}
                aria-label={`Repetições de ${label}`}
              />
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs text-muted">Carga (kg)</span>
              <input
                value={exercise.loads}
                onChange={(e) => change({ loads: e.target.value.replace(/[^\d.,/]/g, "") }, "carga")}
                placeholder="20 ou 20/25/30"
                maxLength={60}
                inputMode="decimal"
                className={cn(fieldClass, "text-center", doubtful("carga"))}
                aria-label={`Carga de ${label}`}
              />
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs text-muted">Descanso (s)</span>
              <input
                value={exercise.rest}
                onChange={(e) => change({ rest: e.target.value.replace(/\D/g, "").slice(0, 3) }, "descanso")}
                placeholder={String(DEFAULT_REST)}
                inputMode="numeric"
                className={cn(fieldClass, "text-center", doubtful("descanso"))}
                aria-label={`Descanso em segundos de ${label}`}
              />
            </label>
          </div>
          <input
            value={exercise.notes}
            onChange={(e) => change({ notes: e.target.value })}
            placeholder="Observações do instrutor (opcional)"
            maxLength={500}
            className={fieldClass}
            aria-label={`Observações de ${label}`}
          />
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {others.length > 0 && (
              <select value="" onChange={(e) => e.target.value && actions.move(key, e.target.value)} aria-label={`Mover ${label} para outra ficha`} className="h-10 min-w-0 max-w-44 rounded-xl border border-line-strong bg-surface px-2.5 text-[13px] text-muted focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line">
                <option value="">Mover para…</option>
                {others.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.name || "Ficha sem nome"}
                  </option>
                ))}
              </select>
            )}
            <button type="button" onClick={() => actions.remove(key)} disabled={sheet.count <= 1} className={buttonClasses("ghost", "sm", "min-h-10 hover:text-danger")} aria-label={`Remover ${label}`}>
              <Trash2 className="size-3.5" aria-hidden /> Remover
            </button>
            <button type="button" onClick={() => { actions.confirm(key); actions.toggle(key, false); }} className={buttonClasses("soft", "sm", "ml-auto min-h-10")} aria-label={`Pronto: ${label}`}>
              Pronto
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
