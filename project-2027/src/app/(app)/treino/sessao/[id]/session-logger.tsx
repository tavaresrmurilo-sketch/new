"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Info, Minus, Plus, Repeat2, Smartphone, SmartphoneNfc, Timer, TrendingDown, TrendingUp, Volume2, VolumeX } from "lucide-react";
import { startTransition, useCallback, useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import { toast } from "sonner";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { buttonClasses } from "@/components/ui/button";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Sheet, SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { ExerciseInfo } from "@/components/features/exercise-info";
import { formatClock, playBeep, useNow, usePreference, useStoredString, useWakeLock, useWakeLockSupported } from "@/lib/client/timer";
import type { EquipmentTag } from "@/lib/training/equipment";
import type { ExerciseDetails } from "@/lib/training/options";
import { formatKg } from "@/lib/training/progress";
import type { Suggestion } from "@/lib/training/progression";
import { addExerciseToSession, addSet, applySuggestedLoad, discardSession, finishSession, removeSet, replaceSessionExercise, saveSet } from "../../actions";
import { ExercisePicker, type ExerciseOption } from "../../_components/exercise-picker";
import { SubstituteList } from "../../_components/substitute-list";

export type LoggerSet = {
  id: string;
  setNumber: number;
  targetReps: string | null;
  reps: number | null;
  loadKg: number | null;
  durationSec: number | null;
  restSeconds: number;
  completed: boolean;
};

export type LoggerExercise = {
  key: string;
  exerciseId: string;
  /** Posição no treino (as séries de um exercício ficam agrupadas por posição). */
  position: number;
  name: string;
  /** Rótulo do grupo muscular (para exibir) e a chave (para buscar substitutos). */
  muscleGroup: string;
  muscleGroupKey: string;
  category: string;
  equipment: string;
  measure: string;
  details: ExerciseDetails;
  notes: string;
  last: { loadKg: number | null; reps: number | null; date: string } | null;
  suggestion: Suggestion | null;
  sets: LoggerSet[];
};

type Values = { reps: string; loadKg: string; durationSec: string };

const numberText = (n: number | null) => (n === null || n === undefined ? "" : String(n).replace(".", ","));
const fromSet = (s: LoggerSet): Values => ({ reps: numberText(s.reps), loadKg: numberText(s.loadKg), durationSec: numberText(s.durationSec) });
const sameValues = (a: Values, b: Values) => a.reps === b.reps && a.loadKg === b.loadKg && a.durationSec === b.durationSec;

/** Meta "10" → 10; "30s" → 30. Faixas como "8-10" não são preenchidas automaticamente. */
function singleTarget(target: string | null): string | null {
  const m = target?.trim().match(/^(\d{1,3})\s*(s|seg|segundos)?$/i);
  return m ? m[1] : null;
}

type Rest = { endsAt: number; total: number };

function parseRest(raw: string | null): Rest | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Rest>;
    return typeof value.endsAt === "number" && typeof value.total === "number" ? { endsAt: value.endsAt, total: value.total } : null;
  } catch {
    return null;
  }
}

function restFor(seconds: number): Rest {
  return { endsAt: Date.now() + seconds * 1000, total: seconds };
}

/** Descanso salvo no aparelho: continua contando se a tela recarregar ou o app for reaberto. */
function useRestTimer(sessionId: string) {
  const [raw, setRaw] = useStoredString(`p27-rest:${sessionId}`);
  const rest = useMemo(() => parseRest(raw), [raw]);
  const setRest = useCallback((next: Rest | null) => setRaw(next ? JSON.stringify(next) : null), [setRaw]);
  return { rest, setRest };
}

export function SessionLogger({
  sessionId,
  planName,
  startedAtIso,
  nowIso,
  exercises,
  options,
  equipment,
  equipmentInformed,
  minor,
}: {
  sessionId: string;
  planName: string;
  startedAtIso: string;
  nowIso: string;
  exercises: LoggerExercise[];
  options: ExerciseOption[];
  equipment: EquipmentTag[];
  equipmentInformed: boolean;
  /** Menor de 18 anos: lembrete extra de técnica e supervisão. */
  minor: boolean;
}) {
  const startedAt = useMemo(() => new Date(startedAtIso).getTime(), [startedAtIso]);
  const now = useNow(new Date(nowIso).getTime(), 1000);

  const allSets = useMemo(() => exercises.flatMap((e) => e.sets), [exercises]);
  const serverDone = useMemo(() => Object.fromEntries(allSets.map((s) => [s.id, s.completed])) as Record<string, boolean>, [allSets]);
  const [done, setDone] = useOptimistic(serverDone, (state, update: { id: string; value: boolean }) => ({ ...state, [update.id]: update.value }));
  const [values, setValues] = useState<Record<string, Values>>({});
  const savedRef = useRef<Record<string, Values>>({});
  const audioRef = useRef<AudioContext | null>(null);
  const { rest, setRest } = useRestTimer(sessionId);
  const [soundOn, setSoundOn] = usePreference("p27-rest-sound", true);
  const [keepAwake, setKeepAwake] = usePreference("p27-keep-awake", true);
  const wakeLockSupported = useWakeLockSupported();
  useWakeLock(keepAwake);
  const [info, setInfo] = useState<LoggerExercise | null>(null);
  const [swap, setSwap] = useState<LoggerExercise | null>(null);

  const valuesOf = (s: LoggerSet): Values => values[s.id] ?? fromSet(s);
  const completedCount = allSets.filter((s) => done[s.id]).length;
  const volume = allSets.reduce((sum, s) => {
    if (!done[s.id]) return sum;
    const v = valuesOf(s);
    const reps = Number(v.reps.replace(",", "."));
    const load = Number(v.loadKg.replace(",", "."));
    return sum + (reps > 0 && load > 0 ? reps * load : 0);
  }, 0);
  const progress = allSets.length ? completedCount / allSets.length : 0;

  function ensureAudio() {
    if (!soundOn || typeof window === "undefined") return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      audioRef.current ??= new Ctx();
      if (audioRef.current.state === "suspended") audioRef.current.resume().catch(() => {});
    } catch {
      /* áudio indisponível */
    }
  }

  function updateValue(set: LoggerSet, field: keyof Values, value: string) {
    setValues((prev) => ({ ...prev, [set.id]: { ...(prev[set.id] ?? fromSet(set)), [field]: value } }));
  }

  function persist(set: LoggerSet, v: Values, completed: boolean) {
    savedRef.current[set.id] = v;
    startTransition(async () => {
      try {
        const result = await saveSet(set.id, v, completed);
        if (!result.ok) toast.error(result.error);
      } catch {
        toast.error("Sem conexão: a série não foi salva. Tente novamente.");
      }
    });
  }

  function onBlurSet(set: LoggerSet) {
    const v = valuesOf(set);
    const last = savedRef.current[set.id] ?? fromSet(set);
    if (!sameValues(v, last)) persist(set, v, Boolean(done[set.id]));
  }

  /** Usa a carga sugerida nas séries pendentes: no servidor e já nos campos da tela. */
  async function applySuggestion(exercise: LoggerExercise, loadKg: number) {
    const result = await applySuggestedLoad(sessionId, exercise.exerciseId, exercise.position, loadKg);
    if (result.ok) {
      const pending = exercise.sets.filter((s) => !done[s.id]);
      setValues((prev) => {
        const next = { ...prev };
        for (const set of pending) {
          next[set.id] = { ...(prev[set.id] ?? fromSet(set)), loadKg: numberText(loadKg) };
          savedRef.current[set.id] = next[set.id];
        }
        return next;
      });
    }
    return result;
  }

  function toggleSet(exercise: LoggerExercise, set: LoggerSet) {
    const next = !done[set.id];
    let v = valuesOf(set);
    if (next) {
      const target = singleTarget(set.targetReps);
      if (exercise.measure === "tempo") {
        if (!v.durationSec && target) v = { ...v, durationSec: target };
        if (!v.durationSec) {
          toast.error("Informe quantos segundos você sustentou.");
          document.getElementById(`dur-${set.id}`)?.focus();
          return;
        }
      } else {
        if (!v.reps && target) v = { ...v, reps: target };
        if (!v.reps) {
          toast.error("Informe quantas repetições você fez.");
          document.getElementById(`reps-${set.id}`)?.focus();
          return;
        }
      }
      setValues((prev) => ({ ...prev, [set.id]: v }));
      ensureAudio();
    }
    savedRef.current[set.id] = v;
    startTransition(async () => {
      setDone({ id: set.id, value: next });
      try {
        const result = await saveSet(set.id, v, next);
        if (!result.ok) toast.error(result.error);
      } catch {
        toast.error("Sem conexão: a série não foi salva. Tente novamente.");
      }
    });
    if (next) {
      const remaining = allSets.filter((s) => s.id !== set.id && !done[s.id]).length;
      if (remaining > 0 && set.restSeconds > 0) setRest(restFor(set.restSeconds));
      else if (remaining === 0) {
        setRest(null);
        toast.success("Todas as séries feitas! Conclua o treino para salvar.");
      }
    }
  }

  return (
    <div className="pb-24">
      <header className="sticky top-0 z-30 -mx-4 mb-5 border-b border-line bg-black/85 px-4 pb-4 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur-xl sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="label-caps flex items-center gap-2 text-accent-bright">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-accent" />
              </span>
              Treino em andamento
            </p>
            <h1 className="num mt-1 line-clamp-2 text-[24px] font-bold uppercase leading-[1.05] text-fg sm:text-[32px]">{planName}</h1>
          </div>
          <FinishSheet sessionId={sessionId} completed={completedCount} total={allSets.length} volume={volume} />
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <HeaderStat label="Tempo" value={formatClock((now - startedAt) / 1000)} />
          <HeaderStat label="Séries" value={`${completedCount}/${allSets.length}`} />
          <HeaderStat label="Volume" value={volume > 0 ? `${Math.round(volume).toLocaleString("pt-BR")} kg` : "—"} />
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label="Séries concluídas" aria-valuemin={0} aria-valuemax={allSets.length} aria-valuenow={completedCount}>
          <motion.div className="h-full rounded-full bg-accent" initial={false} animate={{ width: `${progress * 100}%` }} transition={{ type: "spring", stiffness: 140, damping: 22 }} />
        </div>
      </header>

      {exercises.length === 0 && (
        <div className="rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
          <p className="text-[15px] font-semibold text-fg">Treino livre</p>
          <p className="mt-1.5 text-sm text-muted">Adicione o primeiro exercício para começar a registrar as séries.</p>
        </div>
      )}

      <ol className="space-y-4">
        {exercises.map((exercise, index) => {
          const exerciseDone = exercise.sets.every((s) => done[s.id]);
          const lastSet = exercise.sets[exercise.sets.length - 1];
          const timed = exercise.measure === "tempo";
          return (
            <li key={exercise.key}>
              <section className={cn("rounded-card border bg-surface p-4 transition-colors sm:p-5", exerciseDone ? "border-accent-line" : "border-line")}>
                <div className="flex items-start gap-3">
                  <span className={cn("num flex size-8 shrink-0 items-center justify-center rounded-xl text-sm font-bold", exerciseDone ? "bg-accent text-white" : "bg-surface-3 text-muted")}>
                    {exerciseDone ? <Check className="size-4" strokeWidth={3} /> : index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[16px] font-semibold leading-snug text-fg">{exercise.name}</h2>
                    <p className="mt-0.5 text-xs text-muted">
                      {exercise.muscleGroup} · {exercise.equipment} · meta {exercise.sets.length} × {exercise.sets[0]?.targetReps || "—"}
                      {exercise.sets[0] && exercise.sets[0].restSeconds > 0 ? ` · descanso ${exercise.sets[0].restSeconds} s` : ""}
                    </p>
                    {exercise.last && (
                      <p className="mt-1 text-xs text-dim">
                        Última vez: {exercise.last.loadKg ? formatKg(exercise.last.loadKg) : "sem carga"}
                        {exercise.last.reps ? ` × ${exercise.last.reps}` : ""} ·{" "}
                        {new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${exercise.last.date}T12:00:00Z`))}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {!exerciseDone && (
                      <button type="button" onClick={() => setSwap(exercise)} className={buttonClasses("ghost", "icon-sm")} aria-label={`Trocar ${exercise.name}`}>
                        <Repeat2 className="size-4" />
                      </button>
                    )}
                    <button type="button" onClick={() => setInfo(exercise)} className={buttonClasses("ghost", "icon-sm")} aria-label={`Como fazer: ${exercise.name}`}>
                      <Info className="size-4" />
                    </button>
                  </div>
                </div>
                {exercise.suggestion && !exerciseDone && (
                  <SuggestionRow
                    suggestion={exercise.suggestion}
                    canApply={
                      exercise.suggestion.loadKg !== null &&
                      exercise.measure !== "tempo" &&
                      exercise.sets.some((set) => !done[set.id] && Number(valuesOf(set).loadKg.replace(",", ".")) !== exercise.suggestion!.loadKg)
                    }
                    apply={() => applySuggestion(exercise, exercise.suggestion!.loadKg!)}
                  />
                )}
                {exercise.notes && <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[13px] leading-relaxed text-muted">{exercise.notes}</p>}

                <div className="mt-4">
                  <div className={cn("grid items-center gap-2 px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-dim", timed ? "grid-cols-[2rem_1fr_3rem]" : "grid-cols-[2rem_1fr_1fr_3rem]")}>
                    <span>Série</span>
                    {timed ? <span>Segundos</span> : (
                      <>
                        <span>Carga (kg)</span>
                        <span>Reps</span>
                      </>
                    )}
                    <span className="text-center">Feito</span>
                  </div>
                  <ul className="space-y-1.5">
                    {exercise.sets.map((set) => {
                      const v = valuesOf(set);
                      const isDone = Boolean(done[set.id]);
                      return (
                        <li key={set.id} className={cn("grid items-center gap-2 rounded-2xl p-1 transition-colors", timed ? "grid-cols-[2rem_1fr_3rem]" : "grid-cols-[2rem_1fr_1fr_3rem]", isDone ? "bg-accent-soft" : "bg-transparent")}>
                          <span className={cn("num text-center text-lg font-bold", isDone ? "text-accent-bright" : "text-muted")}>{set.setNumber}</span>
                          {timed ? (
                            <SetInput id={`dur-${set.id}`} label={`Segundos da série ${set.setNumber}`} value={v.durationSec} placeholder={singleTarget(set.targetReps) ?? set.targetReps ?? "seg"} numeric onChange={(val) => updateValue(set, "durationSec", val)} onBlur={() => onBlurSet(set)} done={isDone} />
                          ) : (
                            <>
                              <SetInput id={`load-${set.id}`} label={`Carga da série ${set.setNumber}`} value={v.loadKg} placeholder="—" onChange={(val) => updateValue(set, "loadKg", val)} onBlur={() => onBlurSet(set)} done={isDone} />
                              <SetInput id={`reps-${set.id}`} label={`Repetições da série ${set.setNumber}`} value={v.reps} placeholder={set.targetReps ?? "reps"} numeric onChange={(val) => updateValue(set, "reps", val)} onBlur={() => onBlurSet(set)} done={isDone} />
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleSet(exercise, set)}
                            aria-pressed={isDone}
                            aria-label={isDone ? `Desmarcar série ${set.setNumber}` : `Marcar série ${set.setNumber} como feita`}
                            className={cn(
                              "mx-auto flex size-11 items-center justify-center rounded-2xl border transition-all active:scale-90",
                              isDone ? "border-accent bg-accent text-white" : "border-line-strong bg-surface-2 text-dim hover:text-fg",
                            )}
                          >
                            <Check className="size-5" strokeWidth={isDone ? 3 : 2} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-3 flex gap-2">
                    <ActionButton action={addSet.bind(null, sessionId, exercise.exerciseId)} variant="secondary" size="sm" ariaLabel={`Adicionar série em ${exercise.name}`}>
                      <Plus className="size-3.5" /> Série
                    </ActionButton>
                    {lastSet && (
                      <ConfirmButton
                        action={removeSet.bind(null, lastSet.id)}
                        variant="ghost"
                        size="sm"
                        skipConfirm={!done[lastSet.id]}
                        confirmLabel="Remover série feita?"
                        ariaLabel={`Remover a última série de ${exercise.name}`}
                      >
                        <Minus className="size-3.5" /> Série
                      </ConfirmButton>
                    )}
                  </div>
                </div>
              </section>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <SheetButton title="Adicionar exercício" label="Adicionar exercício" icon={<Plus className="size-4" />} variant="soft" size="lg" className="w-full">
          <ActionForm action={addExerciseToSession} className="space-y-4">
            <input type="hidden" name="sessionId" value={sessionId} />
            <ExercisePicker options={options} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Séries" htmlFor="ex-sets">
                <Input id="ex-sets" name="sets" type="number" inputMode="numeric" min={1} max={10} defaultValue={3} required />
              </Field>
              <Field label="Meta (reps ou tempo)" htmlFor="ex-reps">
                <Input id="ex-reps" name="reps" defaultValue="10" maxLength={20} required />
              </Field>
            </div>
            <SubmitButton size="lg" className="w-full">
              Adicionar ao treino
            </SubmitButton>
          </ActionForm>
        </SheetButton>
        <div className="flex gap-2">
          {wakeLockSupported && (
            <button
              type="button"
              onClick={() => setKeepAwake(!keepAwake)}
              aria-pressed={keepAwake}
              className={buttonClasses(keepAwake ? "secondary" : "ghost", "lg", "flex-1")}
            >
              {keepAwake ? <SmartphoneNfc className="size-4" /> : <Smartphone className="size-4" />}
              {keepAwake ? "Tela sempre ligada" : "Tela pode apagar"}
            </button>
          )}
          <ConfirmButton action={discardSession.bind(null, sessionId)} variant="ghost" size="lg" confirmLabel="Descartar mesmo?" className="flex-1">
            Descartar treino
          </ConfirmButton>
        </div>
      </div>
      <p className="mt-4 text-center text-xs leading-relaxed text-dim">
        Técnica antes da carga. Se sentir dor, pare o exercício.
        {minor && " Menores de 18 anos: sem cargas máximas e com orientação de um professor."}
      </p>

      <RestTimer rest={rest} setRest={setRest} soundOn={soundOn} setSoundOn={setSoundOn} audioRef={audioRef} />

      <Sheet open={info !== null} onClose={() => setInfo(null)} title={info?.name ?? "Exercício"}>
        {info && <ExerciseInfo exercise={info.details} />}
      </Sheet>

      <Sheet
        open={swap !== null}
        onClose={() => setSwap(null)}
        title={swap ? `Trocar ${swap.name}` : "Trocar exercício"}
        description="Aparelho ocupado, falta de equipamento ou desconforto? As séries que faltam passam para o exercício escolhido. A ficha não muda."
      >
        {swap && (
          <SubstituteList
            target={{ id: swap.exerciseId, name: swap.name, muscleGroup: swap.muscleGroupKey, category: swap.category, equipment: swap.equipment, measure: swap.measure }}
            options={options}
            equipment={equipment}
            equipmentInformed={equipmentInformed}
            onPick={async (exerciseId) => {
              const result = await replaceSessionExercise(sessionId, swap.exerciseId, swap.position, exerciseId);
              if (result.ok) {
                // As séries que faltavam passaram para o novo exercício (mesmos ids): sem valores antigos na tela.
                const moved = swap.sets.filter((set) => !done[set.id]).map((set) => set.id);
                setValues((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !moved.includes(id))));
                for (const id of moved) delete savedRef.current[id];
                setSwap(null);
              }
              return result;
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function SuggestionRow({ suggestion, canApply, apply }: { suggestion: Suggestion; canApply: boolean; apply: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }> }) {
  const Icon = suggestion.kind === "reduzir" ? TrendingDown : TrendingUp;
  return (
    <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-accent-line/60 bg-accent-soft px-3 py-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-accent-bright" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-fg">Sugestão: {suggestion.title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{suggestion.detail}</p>
      </div>
      {canApply && (
        <ActionButton action={apply} variant="secondary" size="sm" ariaLabel={`Usar ${suggestion.loadKg ? formatKg(suggestion.loadKg) : "a sugestão"} nas próximas séries`}>
          Usar
        </ActionButton>
      )}
    </div>
  );
}

function HeaderStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">{label}</p>
      <p className="num mt-0.5 text-xl font-bold tabular-nums text-fg">{value}</p>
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
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  numeric?: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
  done: boolean;
}) {
  return (
    <input
      id={id}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      inputMode={numeric ? "numeric" : "decimal"}
      autoComplete="off"
      enterKeyHint="done"
      maxLength={6}
      onChange={(e) => onChange(numeric ? e.target.value.replace(/[^\d]/g, "") : e.target.value.replace(/[^\d.,]/g, ""))}
      onBlur={onBlur}
      onFocus={(e) => e.currentTarget.select()}
      className={cn(
        "num h-11 w-full min-w-0 rounded-xl border bg-surface-2 text-center text-lg font-semibold text-fg placeholder:text-[15px] placeholder:font-medium placeholder:text-dim focus:border-accent focus:outline-none",
        done ? "border-transparent bg-transparent" : "border-line",
      )}
    />
  );
}

function RestTimer({
  rest,
  setRest,
  soundOn,
  setSoundOn,
  audioRef,
}: {
  rest: Rest | null;
  setRest: (r: Rest | null) => void;
  soundOn: boolean;
  setSoundOn: (v: boolean) => void;
  audioRef: React.RefObject<AudioContext | null>;
}) {
  const now = useNow(0, 250, Boolean(rest));
  const signaled = useRef<number | null>(null);
  const remaining = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  // Descanso que terminou há muito tempo (app reaberto depois) não toca nem aparece.
  const stale = rest !== null && now - rest.endsAt > 5000;
  const finished = rest !== null && remaining === 0;

  useEffect(() => {
    if (!rest || remaining > 0 || signaled.current === rest.endsAt) return;
    signaled.current = rest.endsAt;
    if (stale) {
      setRest(null);
      return;
    }
    if (soundOn && audioRef.current) {
      try {
        playBeep(audioRef.current);
      } catch {
        /* sem áudio */
      }
    }
    navigator.vibrate?.([220, 120, 220]);
    const t = setTimeout(() => setRest(null), 4000);
    return () => clearTimeout(t);
  }, [rest, remaining, stale, soundOn, audioRef, setRest]);

  const pct = rest ? Math.min(1, Math.max(0, remaining / rest.total)) : 0;

  return (
    <AnimatePresence>
      {rest && !stale && (
        <motion.div
          key="rest"
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-lg lg:bottom-6 lg:left-[calc(248px+1.5rem)] lg:right-6"
          role="timer"
          aria-live="polite"
        >
          <div className={cn("overflow-hidden rounded-[1.25rem] border shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl", finished ? "border-ok/40 bg-[#07170f]/95" : "border-accent-line bg-surface-2/95")}>
            <div className="flex items-center gap-3 px-4 py-3">
              <Timer className={cn("size-5 shrink-0", finished ? "text-ok" : "text-accent-bright")} />
              <div className="min-w-0 flex-1">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-dim">{finished ? "Descanso concluído" : "Descanso"}</p>
                <p className={cn("num text-[28px] font-bold leading-none tabular-nums", finished ? "text-ok" : "text-fg")}>{finished ? "Próxima série" : formatClock(remaining)}</p>
              </div>
              {!finished && (
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setRest({ endsAt: Math.max(Date.now() + 1000, rest.endsAt - 15000), total: Math.max(rest.total - 15, 1) })} className={buttonClasses("ghost", "sm", "num px-2.5 text-[15px]")} aria-label="Menos 15 segundos">
                    −15
                  </button>
                  <button type="button" onClick={() => setRest({ endsAt: rest.endsAt + 15000, total: rest.total + 15 })} className={buttonClasses("ghost", "sm", "num px-2.5 text-[15px]")} aria-label="Mais 15 segundos">
                    +15
                  </button>
                  <button type="button" onClick={() => setRest(null)} className={buttonClasses("secondary", "sm")}>
                    Pular
                  </button>
                </div>
              )}
              <button type="button" onClick={() => setSoundOn(!soundOn)} className={buttonClasses("ghost", "icon-sm")} aria-label={soundOn ? "Desativar som do descanso" : "Ativar som do descanso"} aria-pressed={soundOn}>
                {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              </button>
            </div>
            <div className="h-1 bg-surface-4">
              <div className={cn("h-full transition-[width] duration-300 ease-linear", finished ? "bg-ok" : "bg-accent")} style={{ width: `${(finished ? 1 : pct) * 100}%` }} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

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

function FinishSheet({ sessionId, completed, total, volume }: { sessionId: string; completed: number; total: number; volume: number }) {
  const [effort, setEffort] = useState<number | null>(null);
  return (
    <SheetButton title="Concluir treino" label="Concluir" variant="primary" size="md" description="Registre como foi o esforço para acompanhar sua recuperação.">
      <ActionForm action={finishSession} className="space-y-5">
        <input type="hidden" name="sessionId" value={sessionId} />
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-dim">Séries feitas</p>
            <p className="num text-2xl font-bold text-fg">
              {completed}
              <span className="text-base text-dim">/{total}</span>
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-dim">Volume</p>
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
                    n >= 9 ? "peer-checked:border-warn/50 peer-checked:bg-warn/15 peer-checked:text-warn" : "peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:text-accent-bright",
                  )}
                >
                  {n}
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 min-h-5 text-xs text-muted">{effort ? `${effort} · ${EFFORT_LABEL[effort]}` : "1 = muito leve · 10 = esforço máximo"}</p>
        </fieldset>
        <Field label="Como foi? (opcional)" htmlFor="finish-notes">
          <Textarea id="finish-notes" name="notes" rows={3} maxLength={2000} placeholder="Sensações, ajustes de carga, o que quer lembrar no próximo treino…" />
        </Field>
        {completed === 0 ? (
          <p className="rounded-xl bg-warn/10 px-3 py-2 text-[13px] text-warn">Nenhuma série marcada como feita. Marque as séries ou descarte o treino.</p>
        ) : (
          completed < total && <p className="text-xs text-dim">As séries não marcadas não entram no histórico.</p>
        )}
        <SubmitButton size="lg" className="w-full" disabled={completed === 0}>
          Salvar treino
        </SubmitButton>
      </ActionForm>
    </SheetButton>
  );
}
