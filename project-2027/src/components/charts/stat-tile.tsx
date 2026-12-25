import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** `neutral`: mostra a variação sem cor de bom ou ruim (ex.: volume de treino, em que mais nem sempre é melhor). */
export type Delta = { value: number; label: string; goodWhenUp?: boolean; neutral?: boolean; format?: (v: number) => string };

/** Indicador: rótulo, valor (dados reais) e variação opcional contra um período nomeado. */
export function StatTile({
  label,
  value,
  unit,
  delta,
  hint,
  className,
  icon,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  delta?: Delta | null;
  hint?: ReactNode;
  className?: string;
  icon?: ReactNode;
}) {
  const good = delta && !delta.neutral ? (delta.value === 0 ? null : (delta.value > 0) === (delta.goodWhenUp ?? true)) : null;
  const fmt = delta?.format ?? ((v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
  return (
    <div className={cn("rounded-2xl border border-line bg-surface-2/60 p-4 max-[374px]:p-3", className)}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted [&>svg]:shrink-0 max-[374px]:[&>svg]:hidden">
        {icon}
        {label}
      </p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-1">
        <span className="num text-[30px] font-bold leading-none text-fg">{value}</span>
        {unit && <span className="text-sm font-medium text-muted max-[374px]:text-xs">{unit}</span>}
      </p>
      {delta && (
        <p className="mt-2 text-[11px] leading-tight">
          <span className={cn("inline-flex items-center gap-0.5 font-semibold", good === null ? "text-muted" : good ? "text-ok" : "text-danger")}>
            {delta.value === 0 ? <Minus className="size-3" aria-hidden /> : delta.value > 0 ? <ArrowUpRight className="size-3" aria-hidden /> : <ArrowDownRight className="size-3" aria-hidden />}
            {delta.value > 0 ? "+" : delta.value < 0 ? "−" : ""}
            {fmt(Math.abs(delta.value))}
          </span>
          <span className="block text-dim">{delta.label}</span>
        </p>
      )}
      {hint && <p className="mt-2 text-[11px] leading-snug text-dim">{hint}</p>}
    </div>
  );
}

/** Medidor de uma razão contra um limite; a trilha é um tom mais claro da mesma cor. */
export function Meter({
  value,
  max,
  tone = "accent",
  label,
  className,
}: {
  value: number;
  max: number;
  tone?: "accent" | "ok" | "warn" | "danger" | "gold";
  label?: string;
  className?: string;
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const colors = {
    accent: ["bg-accent", "bg-accent-soft"],
    ok: ["bg-ok", "bg-ok-soft"],
    warn: ["bg-warn", "bg-warn-soft"],
    danger: ["bg-danger", "bg-danger-soft"],
    gold: ["bg-gold", "bg-gold-soft"],
  }[tone];
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full", colors[1], className)}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={label}
    >
      <div className={cn("progress-grow h-full rounded-full transition-[width] duration-700 ease-out", colors[0])} style={{ width: `${ratio * 100}%` }} />
    </div>
  );
}
