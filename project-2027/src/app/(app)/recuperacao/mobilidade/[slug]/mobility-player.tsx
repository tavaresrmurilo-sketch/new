"use client";

import { AnimatePresence, m } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { announceNavigation } from "@/components/shell/navigation";
import { BACK_LINK } from "@/components/ui/back-link";
import { Button, buttonClasses } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { ProgressRing } from "@/components/ui/progress-ring";
import { cn } from "@/lib/cn";
import { showFailure } from "@/lib/client/notices";
import { formatClock, playBeep, useNow, usePreference, useWakeLock } from "@/lib/client/timer";
import { routineDurationMin, type MobilityRoutine } from "@/lib/recovery/mobility";
import { logMobility } from "../../actions";

type Phase = "idle" | "running" | "paused" | "done";

export function MobilityPlayer({ routine }: { routine: MobilityRoutine }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [index, setIndex] = useState(0);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [pausedLeft, setPausedLeft] = useState<number | null>(null);
  const [activeMs, setActiveMs] = useState(0);
  const runStart = useRef<number | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const [soundOn, setSoundOn] = usePreference("p27-mobility-sound", true);
  const [saving, startSaving] = useTransition();
  const now = useNow(0, 250, phase === "running");
  useWakeLock(phase === "running");

  const step = routine.steps[index];
  const totalSec = routine.steps.reduce((s, st) => s + st.durationSec, 0);
  const leftMs = phase === "running" && endsAt !== null ? Math.max(0, endsAt - now) : phase === "paused" && pausedLeft !== null ? pausedLeft : step.durationSec * 1000;
  const doneSec = routine.steps.slice(0, index).reduce((s, st) => s + st.durationSec, 0) + (step.durationSec - leftMs / 1000);
  const overall = phase === "done" ? 1 : Math.min(1, Math.max(0, doneSec / totalSec));

  function ensureAudio() {
    if (typeof window === "undefined") return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      audio.current ??= new Ctx();
      if (audio.current.state === "suspended") audio.current.resume().catch(() => {});
    } catch {
      /* áudio indisponível */
    }
  }

  function signal() {
    if (soundOn && audio.current) {
      try {
        playBeep(audio.current);
      } catch {
        /* sem áudio */
      }
    }
    navigator.vibrate?.(180);
  }

  function stopClock(at: number) {
    if (runStart.current !== null) {
      const started = runStart.current;
      setActiveMs((ms) => ms + (at - started));
      runStart.current = null;
    }
  }

  function goTo(nextIndex: number, autoplay: boolean) {
    const at = Date.now();
    if (nextIndex >= routine.steps.length) {
      stopClock(at);
      setPhase("done");
      setEndsAt(null);
      setPausedLeft(null);
      return;
    }
    setIndex(nextIndex);
    if (autoplay) {
      setEndsAt(at + routine.steps[nextIndex].durationSec * 1000);
      setPausedLeft(null);
    } else {
      setEndsAt(null);
      setPausedLeft(routine.steps[nextIndex].durationSec * 1000);
    }
  }

  // Fim da etapa: avisa e passa para a próxima (agendado, não durante a renderização).
  useEffect(() => {
    if (phase !== "running" || endsAt === null) return;
    const timer = setTimeout(() => {
      signal();
      goTo(index + 1, true);
    }, Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signal/goTo leem o estado atual a cada etapa
  }, [phase, endsAt, index]);

  function start() {
    ensureAudio();
    const at = Date.now();
    runStart.current = at;
    setEndsAt(at + (pausedLeft ?? step.durationSec * 1000));
    setPausedLeft(null);
    setPhase("running");
  }

  function pause() {
    const at = Date.now();
    stopClock(at);
    setPausedLeft(endsAt !== null ? Math.max(0, endsAt - at) : step.durationSec * 1000);
    setEndsAt(null);
    setPhase("paused");
  }

  function restart() {
    stopClock(Date.now());
    setActiveMs(0);
    setIndex(0);
    setEndsAt(null);
    setPausedLeft(null);
    setPhase("idle");
  }

  function save(minutes: number) {
    startSaving(async () => {
      try {
        const result = await logMobility(routine.slug, minutes);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(result.message ?? "Rotina registrada.");
        announceNavigation("/recuperacao/mobilidade");
        router.push("/recuperacao/mobilidade");
      } catch (error) {
        showFailure(error, "Sem conexão: não foi possível registrar. Tente novamente.");
      }
    });
  }

  const activeMinutes = Math.max(1, Math.round(activeMs / 60000));

  return (
    <div className="mx-auto max-w-2xl pb-10">
      <div className="mb-5 flex items-center justify-between gap-3 lg:max-xl:pr-40">
        <Link href="/recuperacao/mobilidade" className={BACK_LINK}>
          <ChevronLeft className="size-5" aria-hidden /> Mobilidade
        </Link>
        <button type="button" onClick={() => setSoundOn(!soundOn)} className={buttonClasses("ghost", "icon-sm")} aria-pressed={soundOn} aria-label={soundOn ? "Desativar som entre exercícios" : "Ativar som entre exercícios"}>
          {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </button>
      </div>

      <p className="eyebrow">Mobilidade guiada · {routineDurationMin(routine)} min</p>
      <h1 className="title mt-1 text-[31px] leading-[1.08] sm:text-[34px]">{routine.name}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">{routine.focus}</p>

      {phase === "done" ? (
        <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-8 rounded-card border border-leaf-line bg-ok-soft p-6 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-ok-soft text-ok">
            <Check className="size-7" strokeWidth={3} />
          </span>
          <p className="mt-4 text-xl font-semibold text-fg">Rotina concluída</p>
          <p className="mt-1 text-sm text-muted">
            {activeMinutes} {activeMinutes === 1 ? "minuto" : "minutos"} de mobilidade.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button size="lg" onClick={() => save(activeMinutes)} disabled={saving}>
              Registrar {activeMinutes} min
            </Button>
            <Button size="lg" variant="ghost" onClick={restart} disabled={saving}>
              <RotateCcw className="size-4" /> Recomeçar
            </Button>
          </div>
        </m.div>
      ) : (
        <>
          <div className="mt-8 flex flex-col items-center">
            <ProgressRing value={phase === "idle" ? 0 : 1 - leftMs / (step.durationSec * 1000)} size={220} stroke={12} label={`Tempo restante de ${step.name}`}>
              <span className="num text-[64px] font-bold leading-none tabular-nums text-fg">{formatClock(Math.ceil(leftMs / 1000))}</span>
              <span className="mt-1 text-xs font-semibold text-muted">
                {index + 1} de {routine.steps.length}
              </span>
            </ProgressRing>
            <AnimatePresence mode="wait">
              <m.div key={index} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} className="mt-6 text-center" aria-live="polite">
                <p className="text-xl font-semibold text-fg">{step.name}</p>
                <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-muted">{step.cue}</p>
              </m.div>
            </AnimatePresence>
          </div>

          <div className="mt-8 flex items-center justify-center gap-3">
            <Button variant="secondary" size="icon" onClick={() => goTo(Math.max(0, index - 1), phase === "running")} disabled={index === 0} aria-label="Exercício anterior">
              <ChevronLeft className="size-5" />
            </Button>
            {phase === "running" ? (
              <Button size="lg" className="min-w-40" onClick={pause}>
                <Pause className="size-5" /> Pausar
              </Button>
            ) : (
              <Button size="lg" className="min-w-40" onClick={start}>
                <Play className="size-5" /> {phase === "paused" ? "Continuar" : "Começar"}
              </Button>
            )}
            <Button variant="secondary" size="icon" onClick={() => goTo(index + 1, phase === "running")} aria-label={index === routine.steps.length - 1 ? "Terminar rotina" : "Próximo exercício"}>
              <ChevronRight className="size-5" />
            </Button>
          </div>

          <div className="mt-8">
            <div className="mb-2 flex items-center justify-between text-xs text-muted">
              <span>Progresso da rotina</span>
              <span className="tabular-nums">{Math.round(overall * 100)}%</span>
            </div>
            <div className="bar-track">
              <div className="bar-fill transition-[width] duration-300 ease-linear" style={{ width: `${overall * 100}%` }} />
            </div>
          </div>

          <ol className="mt-6 space-y-1.5">
            {routine.steps.map((s, i) => (
              <li
                key={s.name}
                className={cn(
                  "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm",
                  i === index ? "bg-accent-soft text-fg" : i < index ? "text-dim line-through decoration-dim/50" : "text-muted",
                )}
              >
                <span className={cn("num flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", i === index ? "bg-accent text-white" : i < index ? "bg-tile-green text-leaf" : "bg-tile text-fg")}>{i < index ? <Check className="size-3.5" /> : i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="num shrink-0 tabular-nums">{formatClock(s.durationSec)}</span>
              </li>
            ))}
          </ol>

          {phase === "idle" && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <p className="text-sm text-muted">Fez a rotina sem o cronômetro?</p>
              <Button variant="secondary" size="sm" onClick={() => save(routineDurationMin(routine))} disabled={saving}>
                Registrar {routineDurationMin(routine)} min
              </Button>
            </div>
          )}
        </>
      )}

      <p className="mt-8 text-xs leading-relaxed text-dim">Movimentos lentos e sem dor. Respire durante todo o exercício. Se sentir dor, pare.</p>
    </div>
  );
}
