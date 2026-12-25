import { Check } from "lucide-react";
import Link from "next/link";
import { Meter } from "@/components/charts/stat-tile";
import { ProgressRing } from "@/components/ui/progress-ring";
import { cn } from "@/lib/cn";
import type { DailyProgress } from "@/lib/daily-progress";

/** Anel com o progresso geral do dia e uma linha por meta. Em colunas estreitas, o anel fica em cima da lista. */
export function DailyProgressView({ progress }: { progress: DailyProgress }) {
  const pct = progress.overall === null ? null : Math.round(progress.overall * 100);
  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-4 @[17rem]:flex-row @md:gap-6">
        <ProgressRing
          value={progress.overall ?? 0}
          size={104}
          stroke={10}
          color={pct !== null && pct >= 100 ? "var(--color-ok)" : "var(--color-accent)"}
          label={pct === null ? "Sem metas para hoje" : `Progresso de hoje: ${pct}%`}
        >
          <span className="num text-[32px] font-bold leading-none text-fg">{pct ?? "—"}</span>
          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">{pct === null ? "Sem metas" : "% do dia"}</span>
        </ProgressRing>
        <ul className="w-full min-w-0 space-y-1 @[17rem]:w-auto @[17rem]:flex-1">
          {progress.parts.map((p) => (
            <li key={p.key}>
              <Link href={p.href} className="group block rounded-xl py-1 focus-visible:outline-none">
                <div className="mb-1 flex items-center justify-between gap-2 text-[13px] sm:text-sm">
                  <span className="flex items-center gap-1.5 font-semibold text-fg">
                    {p.done && <Check className="size-3.5 text-ok" aria-hidden />}
                    {p.label}
                  </span>
                  <span className={cn("text-xs tabular-nums", p.done ? "text-ok" : "text-muted")}>{p.detail}</span>
                </div>
                <Meter value={p.value} max={1} tone={p.done ? "ok" : "accent"} label={`${p.label}: ${p.detail}`} />
              </Link>
            </li>
          ))}
          {progress.parts.length === 0 && <li className="text-sm text-muted">Defina sua meta de água, hábitos e horários de refeição para acompanhar o dia.</li>}
        </ul>
      </div>
    </div>
  );
}
