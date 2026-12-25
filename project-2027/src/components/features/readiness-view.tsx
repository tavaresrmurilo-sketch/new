import { ProgressRing } from "@/components/ui/progress-ring";
import { cn } from "@/lib/cn";
import { READINESS_LABEL, type Readiness } from "@/lib/recovery/readiness";

const LEVEL_COLOR = { alta: "var(--color-ok)", moderada: "var(--color-warn)", baixa: "var(--color-danger)" } as const;

export function ReadinessRing({ readiness, size = 112 }: { readiness: Readiness; size?: number }) {
  const color = readiness.level ? LEVEL_COLOR[readiness.level] : "var(--color-surface-4)";
  return (
    <ProgressRing value={(readiness.score ?? 0) / 100} size={size} stroke={10} color={color} label={`Prontidão ${readiness.score ?? "sem dados"}`}>
      <span className="num text-[34px] font-bold leading-none text-fg">{readiness.score ?? "—"}</span>
      <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
        {readiness.level ? READINESS_LABEL[readiness.level] : "Sem dados"}
      </span>
    </ProgressRing>
  );
}

/** Explica como a nota foi composta (transparência: só dados registrados pela pessoa). */
export function ReadinessBreakdown({ readiness, className }: { readiness: Readiness; className?: string }) {
  return (
    <ul className={cn("space-y-2", className)}>
      {readiness.components.map((c) => (
        <li key={c.key} className="flex items-center gap-3 text-xs">
          <span className="w-32 shrink-0 text-muted">{c.label}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-accent-soft">
            {c.value !== null && <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(c.value * 100)}%` }} />}
          </span>
          <span className="w-16 text-right tabular-nums text-dim">
            {c.value === null ? (
              <>
                <span aria-hidden>—</span>
                <span className="sr-only">sem registro</span>
              </>
            ) : (
              `peso ${c.weight}`
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
