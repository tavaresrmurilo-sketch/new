"use client";

import { Droplet } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { addWater } from "@/app/(app)/recuperacao/actions";
import { Meter } from "@/components/charts/stat-tile";

export function WaterTracker({ total, goal }: { total: number; goal: number }) {
  const [pending, startTransition] = useTransition();
  const [value, add] = useOptimistic(total, (state: number, amount: number) => state + amount);
  const ratio = goal > 0 ? value / goal : 0;
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <p className="flex items-baseline gap-1.5">
          <span className="num text-4xl font-bold leading-none text-fg">{(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}</span>
          <span className="text-sm text-muted">de {(goal / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L</span>
        </p>
        <span className="text-xs font-semibold text-muted">{Math.round(ratio * 100)}%</span>
      </div>
      <Meter value={value} max={goal} tone={ratio >= 1 ? "ok" : "accent"} label="Hidratação de hoje" className="mt-3" />
      <div className="mt-4 grid grid-cols-3 gap-2">
        {[200, 300, 500].map((amount) => (
          <button
            key={amount}
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                add(amount);
                const result = await addWater(amount);
                if (!result.ok) toast.error(result.error);
              })
            }
            className="flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface-2 text-sm font-semibold text-fg transition-colors hover:border-accent-line hover:bg-accent-soft active:scale-95 disabled:opacity-60"
          >
            <Droplet className="size-3.5 text-accent" /> {amount} ml
          </button>
        ))}
      </div>
    </div>
  );
}
