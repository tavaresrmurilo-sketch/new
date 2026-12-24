"use client";

import { AnimatePresence, m } from "framer-motion";
import { Hourglass, Timer, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatClock, haptic, playBeep, playTick, useNow, useStoredString } from "@/lib/client/timer";

/** `setId`: a série que começou o descanso (desmarcá-la desfaz também o descanso). */
export type Rest = { endsAt: number; total: number; setId?: string };

function parseRest(raw: string | null): Rest | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Rest>;
    return typeof value.endsAt === "number" && typeof value.total === "number" ? { endsAt: value.endsAt, total: value.total, setId: typeof value.setId === "string" ? value.setId : undefined } : null;
  } catch {
    return null;
  }
}

export function restFor(seconds: number, setId?: string): Rest {
  return { endsAt: Date.now() + seconds * 1000, total: seconds, setId };
}

/** Descanso salvo no aparelho: continua contando se a tela recarregar ou o app for reaberto. */
export function useRestTimer(sessionId: string) {
  const [raw, setRaw] = useStoredString(`p27-rest:${sessionId}`);
  const rest = useMemo(() => parseRest(raw), [raw]);
  const setRest = useCallback((next: Rest | null) => setRaw(next ? JSON.stringify(next) : null), [setRaw]);
  return { rest, setRest };
}

type Sound = { soundOn: boolean; setSoundOn: (v: boolean) => void; audioRef: RefObject<AudioContext | null> };

function sound(audioRef: RefObject<AudioContext | null>, on: boolean, play: (ctx: AudioContext) => void) {
  if (!on || !audioRef.current) return;
  try {
    play(audioRef.current);
  } catch {
    /* sem áudio */
  }
}

/** Últimos 3 segundos: toque curto e vibração leve a cada segundo. */
function useTicks(endsAt: number | null, remaining: number, { soundOn, audioRef }: Pick<Sound, "soundOn" | "audioRef">) {
  const ticked = useRef<string | null>(null);
  useEffect(() => {
    if (endsAt === null || remaining < 1 || remaining > 3) return;
    const key = `${endsAt}:${remaining}`;
    if (ticked.current === key) return;
    ticked.current = key;
    sound(audioRef, soundOn, playTick);
    haptic(25);
  }, [endsAt, remaining, soundOn, audioRef]);
}

/** Barra flutuante acima do menu: contagem, botões e, embaixo, o que vem a seguir. */
function TimerBar({
  icon,
  caption,
  value,
  tone,
  actions,
  footer,
  progress,
  soundOn,
  setSoundOn,
}: {
  icon: ReactNode;
  caption: string;
  value: string;
  tone: "normal" | "atencao" | "fim";
  actions: ReactNode;
  footer?: ReactNode;
  progress: number;
} & Pick<Sound, "soundOn" | "setSoundOn">) {
  return (
    <m.div
      initial={{ y: 120, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 120, opacity: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 30 }}
      className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-lg lg:bottom-6 lg:left-[calc(248px+1.5rem)] lg:right-6"
      role="timer"
    >
      {/* A contagem não é lida segundo a segundo; o fim, sim. */}
      <span className="sr-only" role="status">
        {tone === "fim" ? caption : ""}
      </span>
      <div className={cn("overflow-hidden rounded-[1.25rem] border bg-surface-2/95 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl", tone === "fim" ? "border-ok/40" : "border-accent-line")}>
        <div className="flex items-center gap-3 px-4 py-2.5 max-[359px]:gap-1.5 max-[359px]:px-3">
          <span className={cn("shrink-0 max-[359px]:hidden", tone === "fim" ? "text-ok" : "text-accent-bright")}>{icon}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10.5px] font-semibold uppercase tracking-[0.14em] text-dim">{caption}</p>
            <m.p
              key={tone === "fim" ? "fim" : "contando"}
              initial={tone === "fim" ? { scale: 0.9, opacity: 0.6 } : false}
              animate={{ scale: 1, opacity: 1 }}
              className={cn("num text-[28px] font-bold leading-none tabular-nums", tone === "fim" ? "text-ok" : tone === "atencao" ? "text-warn" : "text-fg")}
            >
              {value}
            </m.p>
          </div>
          {actions}
          <button type="button" onClick={() => setSoundOn(!soundOn)} className={buttonClasses("ghost", "icon-sm")} aria-label={soundOn ? "Desativar som do descanso" : "Ativar som do descanso"} aria-pressed={soundOn}>
            {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          </button>
        </div>
        {footer}
        <div className="h-1 bg-surface-4">
          <div className={cn("h-full transition-[width] duration-300 ease-linear", tone === "fim" ? "bg-ok" : "bg-accent")} style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
    </m.div>
  );
}

export function RestTimer({
  rest,
  setRest,
  nextUp,
  ...audio
}: {
  rest: Rest | null;
  setRest: (r: Rest | null) => void;
  /** Próxima série (exercício, número e o planejado). */
  nextUp?: string | null;
} & Sound) {
  const { soundOn, audioRef } = audio;
  const now = useNow(0, 250, Boolean(rest));
  const signaled = useRef<number | null>(null);
  const remaining = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  // Terminou enquanto a tela estava bloqueada ou o app fechado: avisa quanto tempo já passou.
  const missedBy = rest !== null ? Math.floor((now - rest.endsAt) / 1000) : 0;
  const stale = rest !== null && missedBy > 5;
  const finished = rest !== null && remaining === 0;
  useTicks(rest?.endsAt ?? null, remaining, audio);

  useEffect(() => {
    if (!rest || remaining > 0 || signaled.current === rest.endsAt) return;
    signaled.current = rest.endsAt;
    if (stale) {
      // Volta ao app depois do fim: só vibra (o som tocaria fora de hora) e mostra o aviso.
      haptic([120, 80, 120]);
      const t = setTimeout(() => setRest(null), 15_000);
      return () => clearTimeout(t);
    }
    sound(audioRef, soundOn, playBeep);
    haptic([220, 120, 220]);
    const t = setTimeout(() => setRest(null), 4000);
    return () => clearTimeout(t);
  }, [rest, remaining, stale, soundOn, audioRef, setRest]);

  const pct = rest ? Math.min(1, Math.max(0, remaining / rest.total)) : 0;

  return (
    <AnimatePresence>
      {rest && (
        <TimerBar
          key="rest"
          icon={<Timer className="size-5" />}
          caption={stale ? `Descanso terminou há ${formatClock(missedBy)}` : finished ? "Descanso concluído" : "Descanso"}
          value={finished ? "Próxima série" : formatClock(remaining)}
          tone={finished ? "fim" : remaining <= 3 ? "atencao" : "normal"}
          progress={finished ? 1 : pct}
          soundOn={audio.soundOn}
          setSoundOn={audio.setSoundOn}
          actions={
            finished ? (
              <button type="button" onClick={() => setRest(null)} className={buttonClasses("secondary", "sm")}>
                Ok
              </button>
            ) : (
              <div className="flex items-center gap-1.5 max-[359px]:gap-0.5">
                <button type="button" onClick={() => setRest({ ...rest, endsAt: Math.max(Date.now() + 1000, rest.endsAt - 15000), total: Math.max(rest.total - 15, 1) })} className={buttonClasses("ghost", "sm", "num h-10 px-2.5 text-[15px] max-[359px]:px-1")} aria-label="Menos 15 segundos">
                  −15
                </button>
                <button type="button" onClick={() => setRest({ ...rest, endsAt: rest.endsAt + 15000, total: rest.total + 15 })} className={buttonClasses("ghost", "sm", "num h-10 px-2.5 text-[15px] max-[359px]:px-1")} aria-label="Mais 15 segundos">
                  +15
                </button>
                <button type="button" onClick={() => setRest(null)} className={buttonClasses("secondary", "sm", "h-10 max-[359px]:px-2.5")}>
                  Pular
                </button>
              </div>
            )
          }
          footer={
            nextUp && (
              <p className="truncate border-t border-line px-4 py-1.5 text-xs text-muted">
                <span className="font-semibold text-fg">Próximo:</span> {nextUp}
              </p>
            )
          }
        />
      )}
    </AnimatePresence>
  );
}

const READY_SECONDS = 5;

/** Contagem de uma série por tempo (prancha, isometria, esteira): primeiro uns segundos para se posicionar. */
export type Hold = { setId: string; label: string; startsAt: number; endsAt: number; total: number };

export function holdFor(setId: string, label: string, seconds: number): Hold {
  const startsAt = Date.now() + READY_SECONDS * 1000;
  return { setId, label, startsAt, endsAt: startsAt + seconds * 1000, total: seconds };
}

export function HoldTimer({ hold, onCancel, onDone, ...audio }: { hold: Hold | null; onCancel: () => void; onDone: (hold: Hold, seconds: number) => void } & Sound) {
  const { soundOn, audioRef } = audio;
  const now = useNow(0, 250, Boolean(hold));
  const ready = hold !== null && now < hold.startsAt;
  const remaining = hold ? Math.max(0, Math.ceil(((ready ? hold.startsAt : hold.endsAt) - now) / 1000)) : 0;
  const started = useRef<number | null>(null);
  const ended = useRef<number | null>(null);
  useTicks(hold ? (ready ? hold.startsAt : hold.endsAt) : null, remaining, audio);

  // Fim da preparação: toque mais agudo, para quem já está em posição.
  useEffect(() => {
    if (!hold || ready || started.current === hold.startsAt) return;
    started.current = hold.startsAt;
    sound(audioRef, soundOn, (ctx) => playTick(ctx, true));
    haptic(60);
  }, [hold, ready, soundOn, audioRef]);

  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  useEffect(() => {
    if (!hold || ready || remaining > 0 || ended.current === hold.endsAt) return;
    ended.current = hold.endsAt;
    // Com a tela bloqueada o aviso atrasaria: aí só registra.
    if (now - hold.endsAt < 5000) sound(audioRef, soundOn, playBeep);
    haptic([220, 120, 220]);
    onDoneRef.current(hold, hold.total);
  }, [hold, ready, remaining, now, soundOn, audioRef]);

  return (
    <AnimatePresence>
      {hold && (
        <TimerBar
          key="hold"
          icon={<Hourglass className="size-5" />}
          caption={ready ? `Prepare-se · ${hold.label}` : hold.label}
          value={formatClock(remaining)}
          tone={ready || remaining <= 3 ? "atencao" : "normal"}
          progress={ready ? 1 : Math.min(1, Math.max(0, remaining / hold.total))}
          soundOn={audio.soundOn}
          setSoundOn={audio.setSoundOn}
          actions={
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={onCancel} className={buttonClasses("ghost", "sm", "h-10")}>
                Cancelar
              </button>
              {!ready && (
                <button type="button" onClick={() => onDone(hold, Math.max(1, hold.total - remaining))} className={buttonClasses("secondary", "sm", "h-10")}>
                  Parar
                </button>
              )}
            </div>
          }
        />
      )}
    </AnimatePresence>
  );
}
