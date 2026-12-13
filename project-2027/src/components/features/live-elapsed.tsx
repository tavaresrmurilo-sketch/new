"use client";

import { formatClock, useServerNow } from "@/lib/client/timer";

/** Tempo do treino em andamento, atualizado a cada segundo e descontando as pausas. */
export function LiveElapsed({ startedAtIso, pausedAtIso, pausedSec, nowIso }: { startedAtIso: string; pausedAtIso: string | null; pausedSec: number; nowIso: string }) {
  const now = useServerNow(new Date(nowIso).getTime(), 1000, pausedAtIso === null);
  const end = pausedAtIso ? new Date(pausedAtIso).getTime() : now;
  const elapsed = Math.max(0, Math.floor((end - new Date(startedAtIso).getTime()) / 1000) - pausedSec);
  return (
    <span className="num tabular-nums" role="timer" aria-label={`${pausedAtIso ? "Pausado em" : "Tempo de treino"} ${formatClock(elapsed)}`}>
      {formatClock(elapsed)}
      {pausedAtIso && <span className="ml-1.5 text-xs font-semibold uppercase tracking-wider text-warn">pausado</span>}
    </span>
  );
}
