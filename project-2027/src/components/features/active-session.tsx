import { AlarmClockOff, ArrowRight } from "lucide-react";
import Link from "@/components/ui/link";
import { DumbbellIcon } from "@/components/ui/symbols";
import { cn } from "@/lib/cn";
import type { WorkoutSession } from "@/lib/db/schema";
import { forgottenReason, startedLabel } from "@/lib/training/session-clock";
import { LiveElapsed } from "./live-elapsed";

/**
 * Treino em andamento: mostra desde quando, o tempo ao vivo e, se ficou esquecido aberto
 * (outro dia ou horas parado), um aviso para finalizar com a duração certa ou descartar.
 */
export function ActiveSessionNotice({ session, today, timeZone, nowMs: now, compact = false }: { session: WorkoutSession; today: string; timeZone: string; nowMs: number; compact?: boolean }) {
  const reason = forgottenReason(
    { startedAt: session.startedAt, pausedAt: session.pausedAt, pausedSec: session.pausedSec, lastActivityAt: session.lastActivityAt },
    now,
    session.date,
    today,
  );
  const label = startedLabel(session.startedAt, today, timeZone);
  return (
    <Link
      href={`/treino/sessao/${session.id}`}
      className={cn(
        "group flex items-center justify-between gap-3 rounded-[var(--radius-card)] border px-4 py-3.5 transition-colors",
        reason ? "border-warn-line bg-warn-soft hover:bg-warn/15" : "border-accent-line bg-accent-soft hover:bg-accent/16",
        compact ? "" : "sm:px-5 sm:py-4",
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", reason ? "bg-warn-soft text-warn" : "bg-tile text-accent")} aria-hidden>
          {reason ? <AlarmClockOff className="size-5" /> : <DumbbellIcon className="size-5" />}
        </span>
        <span className="min-w-0">
          <span className={cn("block text-xs font-semibold", reason ? "text-warn" : "text-accent-bright")}>
            {reason ? "Treino esquecido em andamento?" : "Treino em andamento"}
          </span>
          <span className="mt-0.5 block truncate text-[15px] font-semibold text-fg">{session.planName}</span>
          <span className="block text-xs text-muted">
            {reason ? (
              <>Iniciado {label}. Toque para finalizar com a duração certa ou descartar.</>
            ) : (
              <>
                Iniciado {label} ·{" "}
                <LiveElapsed startedAtIso={session.startedAt.toISOString()} pausedAtIso={session.pausedAt?.toISOString() ?? null} pausedSec={session.pausedSec} nowIso={new Date(now).toISOString()} />
              </>
            )}
          </span>
        </span>
      </span>
      <ArrowRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
