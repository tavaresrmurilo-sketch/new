"use client";

import { m } from "framer-motion";
import { AlarmClockOff, CheckCheck, Cloud, CloudUpload, Info, Minus, Pause, Play, Plus, Repeat2, Smartphone, SmartphoneNfc, Trophy } from "lucide-react";
import { startTransition, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ExerciseInfo } from "@/components/features/exercise-info";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { buttonClasses } from "@/components/ui/button";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input } from "@/components/ui/field";
import { Sheet, SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { formatClock, haptic, usePreference, useServerNow, useWakeLock, useWakeLockSupported } from "@/lib/client/timer";
import { formatDateShort } from "@/lib/dates";
import type { EquipmentTag } from "@/lib/training/equipment";
import { loadFollowers, nextUp, setsText } from "@/lib/training/live";
import { detectRecords, formatRecord, type PreviousBest } from "@/lib/training/records";
import type { ForgottenReason } from "@/lib/training/session-clock";
import {
  addExerciseToSession,
  addSet,
  continueForgottenSession,
  discardSession,
  finishSession,
  pauseSession,
  removeSet,
  replaceSessionExercise,
  resumeSession,
} from "../../actions";
import { ExercisePicker, type ExerciseOption } from "../../_components/exercise-picker";
import { SubstituteList } from "../../_components/substitute-list";
import { FinishSheet, type LoadChange } from "./finish-sheet";
import { HoldTimer, RestTimer, holdFor, restFor, useRestTimer, type Hold } from "./floating-timer";
import { SetRow } from "./set-row";
import {
  completedValues,
  describeNext,
  doneSetOf,
  entryFrom,
  invalidOf,
  numberOf,
  numberText,
  plannedSummary,
  setGrid,
  timingOf,
  type Entry,
  type LoggerExercise,
  type LoggerSet,
  type Values,
} from "./set-values";
import { useSetSync } from "./use-set-sync";



/** Rola até um elemento depois que a tela muda. "nearest" só rola se ele estiver escondido. */
function scrollTo(id: string, block: "start" | "nearest") {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block }), 350);
}

export function SessionLogger({
  sessionId,
  planName,
  startedAtIso,
  pausedAtIso,
  pausedSec: serverPausedSec,
  startedLabel,
  forgotten,
  nowIso,
  exercises,
  lastExerciseKey,
  options,
  equipment,
  equipmentInformed,
  minor,
  hasPlan = false,
  openFinish = false,
}: {
  sessionId: string;
  planName: string;
  startedAtIso: string;
  /** Início da pausa atual (null = cronômetro rodando). */
  pausedAtIso: string | null;
  pausedSec: number;
  /** "hoje às 07:30", "ontem às 18:05"... */
  startedLabel: string;
  /** Treino esquecido em andamento (começou em outro dia ou está parado há horas). */
  forgotten: { reason: ForgottenReason; suggestedMin: number } | null;
  nowIso: string;
  exercises: LoggerExercise[];
  /** Exercício da última série marcada: ao reabrir, o treino continua dele. */
  lastExerciseKey: string | null;
  options: ExerciseOption[];
  equipment: EquipmentTag[];
  equipmentInformed: boolean;
  /** Menor de 18 anos: lembrete extra de técnica e supervisão. */
  minor: boolean;
  /** Treino iniciado a partir de uma ficha (permite atualizar as cargas da ficha ao concluir). */
  hasPlan?: boolean;
  /** Abre direto a tela de concluir (vindo do "Concluir treino" da ficha do dia). */
  openFinish?: boolean;
}) {
  const startedAt = useMemo(() => new Date(startedAtIso).getTime(), [startedAtIso]);
  // Hora corrigida pelo relógio do servidor; o tempo sai sempre dos horários gravados, então
  // continua certo com a tela bloqueada ou o app fechado.
  const now = useServerNow(new Date(nowIso).getTime(), 1000);
  const serverClock = useMemo(() => ({ pausedAt: pausedAtIso ? new Date(pausedAtIso).getTime() : null, pausedSec: serverPausedSec }), [pausedAtIso, serverPausedSec]);
  const [clock, setClock] = useState(serverClock);
  const [syncedClock, setSyncedClock] = useState(serverClock);
  if (serverClock !== syncedClock) {
    setSyncedClock(serverClock);
    setClock(serverClock);
  }
  const paused = clock.pausedAt !== null;
  const elapsed = Math.max(0, Math.floor(((clock.pausedAt ?? now) - startedAt) / 1000) - clock.pausedSec);
  const [showForgotten, setShowForgotten] = useState(forgotten !== null);
  const [finishOpen, setFinishOpen] = useState(openFinish);
  const [durationPrefill, setDurationPrefill] = useState<number | null>(null);

  function resumeLocally() {
    setClock((c) => (c.pausedAt === null ? c : { pausedAt: null, pausedSec: c.pausedSec + Math.max(0, Math.floor((now - c.pausedAt) / 1000)) }));
  }

  function togglePause() {
    haptic(12);
    if (paused) {
      resumeLocally();
      startTransition(async () => {
        try {
          const r = await resumeSession(sessionId);
          if (!r.ok) toast.error(r.error);
        } catch {
          toast.error("Sem conexão: tente retomar de novo.");
        }
      });
    } else {
      setClock((c) => ({ ...c, pausedAt: now }));
      startTransition(async () => {
        try {
          const r = await pauseSession(sessionId);
          if (!r.ok) toast.error(r.error);
        } catch {
          toast.error("Sem conexão: tente pausar de novo.");
        }
      });
    }
  }

  /* --------------------------------- Séries --------------------------------- */

  const { entries, units, change, flush, viaServer, syncState, problem } = useSetSync(sessionId, exercises);
  const allSets = useMemo(() => exercises.flatMap((e) => e.sets), [exercises]);
  const entryOf = (s: LoggerSet, from: Record<string, Entry> = entries): Entry => from[s.id] ?? entryFrom(s, units[s.id] ?? "s");
  const isDone = (id: string) => Boolean(entries[id]?.completed);
  const valuesOf = (s: LoggerSet): Values => entryOf(s).values;
  const audioRef = useRef<AudioContext | null>(null);
  const { rest, setRest } = useRestTimer(sessionId);
  const [hold, setHold] = useState<Hold | null>(null);
  const [soundOn, setSoundOn] = usePreference("p27-rest-sound", true);
  const [keepAwake, setKeepAwake] = usePreference("p27-keep-awake", true);
  const wakeLockSupported = useWakeLockSupported();
  useWakeLock(keepAwake);
  const [info, setInfo] = useState<LoggerExercise | null>(null);
  const [swap, setSwap] = useState<LoggerExercise | null>(null);
  // Exercício em que a pessoa está. Quem pula um aparelho ocupado continua no que escolheu.
  const [activeKey, setActiveKey] = useState(lastExerciseKey);

  const current = nextUp(exercises, isDone, activeKey);
  const following = current && nextUp(exercises, (id) => isDone(id) || current.exercise.sets.some((s) => s.id === id), current.exercise.key);
  const completedCount = allSets.filter((s) => isDone(s.id)).length;
  const allDone = allSets.length > 0 && completedCount === allSets.length;
  const exercisesDone = exercises.filter((e) => e.sets.length > 0 && e.sets.every((s) => isDone(s.id))).length;
  const volume = allSets.reduce((sum, s) => {
    if (!isDone(s.id)) return sum;
    const v = valuesOf(s);
    return sum + (numberOf(v.reps) ?? 0) * (numberOf(v.loadKg) ?? 0);
  }, 0);
  const progress = allSets.length ? completedCount / allSets.length : 0;
  const needsFix = allSets.some((s) => {
    const bad = invalidOf(valuesOf(s), units[s.id] ?? "s");
    return bad.reps || bad.loadKg || bad.duration;
  });
  // Recordes deste treino até agora (a mesma regra do resumo).
  const records = useMemo(() => {
    const bests = new Map<string, PreviousBest>(exercises.flatMap((e) => (e.best ? [[e.exerciseId, e.best] as const] : [])));
    const sets = exercises.flatMap((e) =>
      e.sets.map((s) => {
        const entry = entries[s.id];
        return { exerciseId: e.exerciseId, name: e.name, measure: e.measure, completed: Boolean(entry?.completed), ...(entry ? doneSetOf(entry.values, units[s.id] ?? "s") : { reps: null, loadKg: null, durationSec: null }) };
      }),
    );
    return new Map(detectRecords(sets, bests).map((r) => [r.exerciseId, r]));
  }, [entries, exercises, units]);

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

  function updateValue(set: LoggerSet, field: "reps" | "duration", value: string) {
    const entry = entryOf(set);
    change([{ id: set.id, entry: { ...entry, values: { ...entry.values, [field]: value } } }], false);
  }

  // Séries que seguem a carga da que está sendo mudada. Valem até a pessoa mexer na carga de outra:
  // enquanto digita (ou toca no +), o valor passa por cargas que não são as que ela quer comparar.
  const followRef = useRef<{ setId: string; count: number; ids: string[] } | null>(null);

  /** Carga nova numa série e nas que a acompanham (ver loadFollowers). */
  function updateLoad(exercise: LoggerExercise, set: LoggerSet, value: string) {
    if (followRef.current?.setId !== set.id || followRef.current.count !== exercise.sets.length) {
      followRef.current = { setId: set.id, count: exercise.sets.length, ids: loadFollowers(exercise.sets.map((s) => s.id), set.id, (id) => entries[id]?.values.loadKg ?? "", isDone) };
    }
    const { ids } = followRef.current;
    change(
      exercise.sets
        .filter((s) => s.id === set.id || (ids.includes(s.id) && !isDone(s.id)))
        .map((s) => {
          const entry = entryOf(s);
          return { id: s.id, entry: { ...entry, values: { ...entry.values, loadKg: value } } };
        }),
      false,
    );
  }

  /** Marca ou desmarca séries de um exercício. Ao marcar, começa o descanso e mostra a próxima. */
  function mark(exercise: LoggerExercise, sets: LoggerSet[], done: boolean, { rested = null, values }: { rested?: LoggerSet | null; values?: Partial<Values> } = {}) {
    const changes = sets
      .filter((s) => isDone(s.id) !== done)
      .map((s) => {
        const unit = units[s.id] ?? "s";
        const typed = { ...valuesOf(s), ...values };
        return { id: s.id, entry: { completed: done, values: done ? completedValues(exercise, s, typed, unit) : typed } };
      });
    if (changes.length === 0) return;
    change(changes, true);
    if (hold && changes.some((c) => c.id === hold.setId)) setHold(null);
    if (!done) {
      if (rest?.setId && changes.some((c) => c.id === rest.setId)) setRest(null);
      return;
    }
    ensureAudio();
    haptic(15);
    // Marcar uma série retoma o cronômetro se estava pausado (o servidor faz o mesmo).
    resumeLocally();
    setActiveKey(exercise.key);
    const doneNow = (id: string) => isDone(id) || changes.some((c) => c.id === id);
    const upcoming = nextUp(exercises, doneNow, exercise.key);
    setRest(upcoming && rested && rested.restSeconds > 0 ? restFor(rested.restSeconds, rested.id) : null);
    if (!upcoming) scrollTo("treino-feito", "nearest");
    else if (upcoming.exercise.key !== exercise.key) scrollTo(`ex-${upcoming.exercise.key}`, "start");
    else scrollTo(`serie-${upcoming.set.id}`, "nearest");
  }

  function startHold(exercise: LoggerExercise, set: LoggerSet, seconds: number) {
    ensureAudio();
    haptic(12);
    setRest(null);
    setActiveKey(exercise.key);
    setHold(holdFor(set.id, `${exercise.name}, série ${set.setNumber}`, seconds));
  }

  function endHold({ setId }: Hold, seconds: number) {
    const exercise = exercises.find((e) => e.sets.some((s) => s.id === setId));
    const set = exercise?.sets.find((s) => s.id === setId);
    setHold(null);
    if (!exercise || !set) return;
    const duration = units[setId] === "min" ? numberText(Math.round((seconds / 60) * 100) / 100) : String(seconds);
    mark(exercise, [set], true, { rested: set, values: { duration } });
  }

  const loadChanges: LoadChange[] = hasPlan
    ? exercises.flatMap((ex) => {
        if (timingOf(ex).timed) return [];
        const changed = ex.sets.filter((st) => {
          if (!isDone(st.id)) return false;
          const actual = numberOf(valuesOf(st).loadKg);
          return actual !== null && actual > 0 && actual !== st.targetLoadKg;
        });
        if (changed.length === 0) return [];
        const planned = ex.sets.map((st) => (st.targetLoadKg ? numberText(st.targetLoadKg) : "—")).join("/");
        const actual = ex.sets.map((st) => (isDone(st.id) && valuesOf(st).loadKg ? valuesOf(st).loadKg : "—")).join("/");
        return [{ exerciseId: ex.exerciseId, name: ex.name, planned, actual }];
      })
    : [];

  return (
    <div className="pb-24">
      {/* Acima da barra fixa: some ao rolar, e a barra ocupa pouco da tela durante o treino. */}
      <div className="relative z-[31] mb-1">
        <p className="label-caps flex items-center gap-2 text-accent-bright">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
          Treino em andamento
        </p>
        <h1 className="title mt-1 line-clamp-2 text-[23px] leading-[1.08] sm:text-[28px]">{planName}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-dim">
          <p>Iniciado {startedLabel}</p>
          {volume > 0 && <p className="num">{Math.round(volume).toLocaleString("pt-BR")} kg de volume</p>}
        </div>
      </div>
      <header className="sticky top-[env(safe-area-inset-top)] z-30 -mx-4 mb-4 border-b border-line bg-bg/85 px-4 py-2.5 backdrop-blur-xl before:absolute before:inset-x-0 before:bottom-full before:h-[env(safe-area-inset-top)] before:bg-bg/85 before:backdrop-blur-xl sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none lg:before:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-4 sm:gap-7">
            <HeaderStat label={paused ? "Pausado" : "Tempo"} value={showForgotten ? "—" : formatClock(elapsed)} highlight={paused} />
            <HeaderStat label="Séries" value={`${completedCount}/${allSets.length}`} />
            <HeaderStat label="Exercícios" value={`${exercisesDone}/${exercises.length}`} className="max-[389px]:hidden" />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={togglePause}
              aria-pressed={paused}
              aria-label={paused ? "Retomar o treino" : "Pausar o treino"}
              className={buttonClasses(paused ? "primary" : "secondary", "icon")}
            >
              {paused ? <Play className="size-5 fill-current" /> : <Pause className="size-5 fill-current" />}
            </button>
            <button type="button" onClick={() => setFinishOpen(true)} className={buttonClasses("primary", "md", "px-4")}>
              Concluir
            </button>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label="Progresso do treino" aria-valuemin={0} aria-valuemax={allSets.length} aria-valuenow={completedCount} aria-valuetext={`${Math.round(progress * 100)}% das séries`}>
            <m.div className="h-full rounded-full bg-accent" initial={false} animate={{ width: `${progress * 100}%` }} transition={{ type: "spring", stiffness: 140, damping: 22 }} />
          </div>
          <span className="num text-[11px] font-semibold text-muted">{Math.round(progress * 100)}%</span>
          <span role="status" aria-live="polite" className={cn("flex min-w-[52px] items-center justify-end gap-1 text-[11px]", needsFix ? "text-danger" : syncState === "pendente" ? "text-warn" : "text-dim")}>
            {syncState === "salvo" && !needsFix ? <Cloud className="size-3" aria-hidden /> : <CloudUpload className="size-3" aria-hidden />}
            {needsFix ? "Corrija o valor em vermelho" : syncState === "salvo" ? "Salvo" : syncState === "salvando" ? "Salvando…" : "Salvo no aparelho"}
          </span>
        </div>
        {problem && (
          <p role="alert" className="mt-2 rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs leading-relaxed text-fg">
            {problem}
          </p>
        )}
      </header>

      <FinishSheet
        sessionId={sessionId}
        completed={completedCount}
        total={allSets.length}
        volume={volume}
        open={finishOpen}
        onClose={() => {
          setFinishOpen(false);
          setDurationPrefill(null);
        }}
        // Envia antes as séries ainda não confirmadas: o histórico leva tudo o que foi marcado.
        action={(formData) => viaServer(() => finishSession(formData))}
        elapsedMin={Math.max(1, Math.round(elapsed / 60))}
        durationPrefill={durationPrefill}
        loadChanges={loadChanges}
      />

      {showForgotten && forgotten && (
        <section role="alert" className="mb-5 rounded-card border border-warn-line bg-warn-soft p-4 sm:p-5">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-fg">
            <AlarmClockOff className="size-4.5 text-warn" aria-hidden /> Treino esquecido em andamento?
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            {forgotten.reason === "pausa_longa"
              ? `Está pausado há muito tempo (iniciado ${startedLabel}).`
              : forgotten.reason === "outro_dia"
                ? `Este treino foi iniciado ${startedLabel} e continua aberto.`
                : `Nenhuma atividade há mais de 3 horas (iniciado ${startedLabel}).`}{" "}
            {forgotten.suggestedMin > 0 ? `Pelas séries registradas, durou cerca de ${forgotten.suggestedMin} min.` : "Nenhuma série foi registrada."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {completedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDurationPrefill(forgotten.suggestedMin);
                  setFinishOpen(true);
                }}
                className={buttonClasses("primary", "sm")}
              >
                Finalizar com a duração certa
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                startTransition(async () => {
                  try {
                    const r = await continueForgottenSession(sessionId);
                    if (r.ok) {
                      setShowForgotten(false);
                      if (r.message) toast.success(r.message);
                    } else toast.error(r.error);
                  } catch {
                    toast.error("Sem conexão: tente de novo.");
                  }
                })
              }
              className={buttonClasses("secondary", "sm")}
            >
              Continuar treinando agora
            </button>
            <ConfirmButton action={() => viaServer(() => discardSession(sessionId), { anyway: true })} variant="ghost" size="sm" confirmLabel="Descartar mesmo?">
              Descartar
            </ConfirmButton>
          </div>
        </section>
      )}

      {exercises.length === 0 && (
        <div className="rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
          <p className="text-[15px] font-semibold text-fg">Treino livre</p>
          <p className="mt-1.5 text-sm text-muted">Adicione o primeiro exercício para começar a registrar as séries.</p>
        </div>
      )}

      <ol className="space-y-4">
        {exercises.map((exercise, index) => {
          const exerciseDone = exercise.sets.length > 0 && exercise.sets.every((s) => isDone(s.id));
          const lastSet = exercise.sets[exercise.sets.length - 1];
          const { timed, unit } = timingOf(exercise);
          const isCurrent = exercise.key === current?.exercise.key;
          const isNext = exercise.key === following?.exercise.key;
          const done = exercise.sets.filter((s) => isDone(s.id));
          const doneText = setsText(done.map((s) => doneSetOf(valuesOf(s), unit)), timed);
          const last = exercise.recent[0];
          const lastText = last ? setsText(last.sets, timed) : "";
          const record = records.get(exercise.exerciseId);
          return (
            <li key={exercise.key}>
              <section
                id={`ex-${exercise.key}`}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={exercise.name}
                className={cn(
                  "scroll-mt-[calc(5.75rem+env(safe-area-inset-top))] rounded-card border bg-surface p-4 transition-colors sm:p-5 lg:scroll-mt-6",
                  exerciseDone ? "border-leaf-line bg-ok-soft/40" : isCurrent ? "border-accent ring-1 ring-accent/40" : "border-line",
                )}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => mark(exercise, exercise.sets, !exerciseDone)}
                    aria-pressed={exerciseDone}
                    aria-label={exerciseDone ? `Desfazer conclusão de ${exercise.name}` : `${index + 1}. Marcar ${exercise.name} como concluído`}
                    title={exerciseDone ? "Desfazer conclusão" : "Marcar o exercício inteiro como feito"}
                    className={cn(
                      "num flex size-11 shrink-0 items-center justify-center rounded-2xl border text-sm font-bold transition-all active:scale-90",
                      exerciseDone ? "border-ok bg-ok text-bg" : "border-line-strong bg-surface-2 text-muted hover:text-fg",
                    )}
                  >
                    {exerciseDone ? <CheckCheck className="check-pop size-5" strokeWidth={2.5} /> : index + 1}
                  </button>
                  <div className="min-w-0 flex-1">
                    {exerciseDone ? (
                      <p className="mb-0.5 text-[10.5px] font-bold uppercase tracking-[0.07em] text-ok">Concluído</p>
                    ) : (
                      (isCurrent || isNext) && (
                        <p className={cn("mb-0.5 text-[10.5px] font-bold uppercase tracking-[0.07em]", isCurrent ? "text-accent-bright" : "text-dim")}>{isCurrent ? "Agora" : "Próximo"}</p>
                      )
                    )}
                    <h2 className="text-[16px] font-semibold leading-snug text-fg">{exercise.name}</h2>
                    <p className="mt-0.5 text-pretty text-xs text-muted">
                      <span className="font-medium text-fg">Planejado:</span> {plannedSummary(exercise, timed)}
                      {exercise.sets[0] && exercise.sets[0].restSeconds > 0 ? ` · descanso ${exercise.sets[0].restSeconds}\u00a0s` : ""}
                    </p>
                    <p className={cn("mt-0.5 text-xs", exerciseDone ? "text-ok" : "text-muted")}>
                      <span className="font-medium text-fg">Feito:</span> {done.length} de {exercise.sets.length} {exercise.sets.length === 1 ? "série" : "séries"}{doneText ? ` · ${doneText}` : ""}
                    </p>
                    {last && lastText && (
                      <p className="mt-0.5 text-pretty text-xs text-dim">
                        Última vez, {formatDateShort(last.date)}: {lastText}
                      </p>
                    )}
                    {record && (
                      <p role="status" className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">
                        <Trophy className="size-3.5" aria-hidden /> Recorde: {formatRecord(record)}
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
                {exercise.notes && <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[13px] leading-relaxed text-muted">{exercise.notes}</p>}

                <div className="mt-4">
                  <div className={cn("grid items-center gap-2 px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-dim max-[359px]:tracking-normal", setGrid(timed))}>
                    <span>
                      <span className="max-[359px]:sr-only">Série</span>
                    </span>
                    <span className="text-center">Meta</span>
                    {timed ? (
                      <span className="text-center">{unit === "min" ? "Minutos" : "Segundos"}</span>
                    ) : (
                      <>
                        <span className="text-center">Carga (kg)</span>
                        <span className="text-center">Reps</span>
                      </>
                    )}
                    <span className="text-center">Feito</span>
                  </div>
                  <ul className="space-y-1.5">
                    {exercise.sets.map((set, n) => (
                      <SetRow
                        key={set.id}
                        measure={exercise.measure}
                        set={set}
                        entry={entryOf(set)}
                        timed={timed}
                        unit={unit}
                        now={set.id === current?.set.id}
                        last={last?.sets[n] ?? null}
                        holding={hold?.setId === set.id}
                        minor={minor}
                        onLoad={(value) => updateLoad(exercise, set, value)}
                        onValue={(field, value) => updateValue(set, field, value)}
                        onBlur={() => void flush()}
                        onToggle={() => mark(exercise, [set], !isDone(set.id), { rested: set })}
                        onHold={(seconds) => startHold(exercise, set, seconds)}
                      />
                    ))}
                  </ul>
                  <div className="mt-3 flex gap-2">
                    <ActionButton action={() => viaServer(() => addSet(sessionId, exercise.exerciseId, exercise.position))} variant="secondary" size="sm" ariaLabel={`Adicionar série em ${exercise.name}`}>
                      <Plus className="size-3.5" /> Série
                    </ActionButton>
                    {lastSet && (
                      <ConfirmButton
                        action={() => viaServer(() => removeSet(lastSet.id))}
                        variant="ghost"
                        size="sm"
                        skipConfirm={!isDone(lastSet.id)}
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

      {allDone && (
        <section id="treino-feito" className="mt-5 scroll-mb-28 rounded-card border border-leaf-line bg-ok-soft/40 p-5 text-center">
          <p className="flex items-center justify-center gap-2 text-[15px] font-semibold text-fg">
            <CheckCheck className="size-5 text-ok" aria-hidden /> Todas as séries feitas!
          </p>
          <p className="mt-1 text-sm text-muted">Conclua para guardar o treino no histórico e ver o resumo.</p>
          <button type="button" onClick={() => setFinishOpen(true)} className={buttonClasses("primary", "lg", "mt-4 w-full")}>
            Concluir treino
          </button>
        </section>
      )}

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <SheetButton title="Adicionar exercício" label="Adicionar exercício" icon={<Plus className="size-4" />} variant="soft" size="lg" className="w-full">
          <ActionForm action={(formData) => viaServer(() => addExerciseToSession(formData))} className="space-y-4">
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
            <p className="text-xs text-dim">Só neste treino: a ficha não muda.</p>
            <SubmitButton size="lg" className="w-full">
              Adicionar ao treino
            </SubmitButton>
          </ActionForm>
        </SheetButton>
        <div className="flex flex-wrap gap-2">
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
          <ConfirmButton action={() => viaServer(() => discardSession(sessionId), { anyway: true })} variant="ghost" size="lg" confirmLabel="Descartar mesmo?" className="flex-1">
            Descartar treino
          </ConfirmButton>
        </div>
      </div>
      <p className="mt-4 text-center text-xs leading-relaxed text-dim">
        Técnica antes da carga. Se sentir dor, pare o exercício.
        {minor && " Menores de 18 anos: sem cargas máximas e com orientação de um professor."}
      </p>
      {/* Espaço para o cronômetro: no fim da página, ele não cobre os botões. */}
      {(rest || hold) && <div className="h-20 lg:h-24" aria-hidden />}

      <RestTimer rest={hold ? null : rest} setRest={setRest} soundOn={soundOn} setSoundOn={setSoundOn} audioRef={audioRef} nextUp={current && describeNext(current.exercise, current.set, valuesOf(current.set))} />
      <HoldTimer hold={hold} onCancel={() => setHold(null)} onDone={endHold} soundOn={soundOn} setSoundOn={setSoundOn} audioRef={audioRef} />

      <Sheet open={info !== null} onClose={() => setInfo(null)} title={info?.name ?? "Exercício"}>
        {info && (
          <>
            {info.recent.length > 0 && <RecentSessions exercise={info} />}
            <ExerciseInfo exercise={info.details} />
          </>
        )}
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
              const result = await viaServer(
                () => replaceSessionExercise(sessionId, swap.exerciseId, swap.position, exerciseId),
                { reset: swap.sets.map((s) => s.id) },
              );
              if (result.ok) {
                // Quem troca vai fazer o exercício novo agora.
                setActiveKey(`${swap.position}:${exerciseId}`);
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

function HeaderStat({ label, value, highlight = false, className }: { label: string; value: string; highlight?: boolean; className?: string }) {
  return (
    <div className={className}>
      <p className={cn("text-[10px] font-semibold uppercase tracking-[0.07em]", highlight ? "text-warn" : "text-dim")}>{label}</p>
      <p className={cn("num text-xl font-bold leading-tight tabular-nums", highlight ? "text-warn motion-safe:animate-pulse" : "text-fg")}>{value}</p>
    </div>
  );
}

/** As últimas vezes em que a pessoa fez este exercício, para decidir a carga de hoje. */
function RecentSessions({ exercise }: { exercise: LoggerExercise }) {
  const { timed } = timingOf(exercise);
  return (
    <div className="mb-5">
      <p className="label-caps mb-1.5">Suas últimas vezes</p>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-2">
        {exercise.recent.map((r) => (
          <li key={r.date} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="shrink-0 text-muted">{formatDateShort(r.date)}</span>
            <span className="text-right">
              <span className="num font-semibold text-fg">{setsText(r.sets, timed) || `${r.sets.length} séries`}</span>
              {r.effort && <span className="block text-xs text-dim">esforço {r.effort}/10</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
