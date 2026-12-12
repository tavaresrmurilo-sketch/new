"use client";

import { Droplet, Undo2 } from "lucide-react";
import { useOptimistic, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { undoLastWater } from "@/app/(app)/recuperacao/actions";
import { Meter } from "@/components/charts/stat-tile";
import { VoiceWaterButton } from "@/components/features/voice-water-button";
import { queuedOfflineMl, registerWater, subscribeWaterQueue } from "@/lib/client/water-queue";
import { DEFAULT_WATER_CONTAINERS, type WaterContainer } from "@/lib/hydration";

const liters = (ml: number) => (ml / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export function WaterTracker({ total, goal, containers = DEFAULT_WATER_CONTAINERS }: { total: number; goal: number; containers?: WaterContainer[] }) {
  const [pending, startTransition] = useTransition();
  const [optimistic, add] = useOptimistic(total, (state: number, amount: number) => Math.max(0, state + amount));
  // Água registrada sem internet: já aparece no total enquanto espera para ser enviada.
  const queued = useSyncExternalStore(subscribeWaterQueue, () => queuedOfflineMl(), () => 0);
  const value = optimistic + queued;
  const ratio = goal > 0 ? value / goal : 0;
  const list = containers.length > 0 ? containers : DEFAULT_WATER_CONTAINERS;

  function register(amount: number) {
    // Sem internet, o registro vai direto para a fila do aparelho (que já entra no total exibido).
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      void registerWater(amount).then((result) => (result.ok ? toast(result.message) : toast.error(result.error)));
      return;
    }
    startTransition(async () => {
      add(amount);
      const result = await registerWater(amount);
      if (!result.ok) toast.error(result.error);
      else if (result.queued) toast(result.message);
    });
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <p className="flex items-baseline gap-1.5">
          <span className="num text-4xl font-bold leading-none text-fg">{liters(value)}</span>
          <span className="text-sm text-muted">de {liters(goal)} L</span>
        </p>
        <span className="text-xs font-semibold text-muted">{Math.round(ratio * 100)}%</span>
      </div>
      <Meter value={value} max={goal} tone={ratio >= 1 ? "ok" : "accent"} label="Hidratação de hoje" className="mt-3" />
      <div className="mt-4 grid grid-cols-3 gap-2">
        {list.map((c) => (
          <button
            key={`${c.label}-${c.ml}`}
            type="button"
            disabled={pending}
            onClick={() => register(c.ml)}
            className="flex h-12 flex-col items-center justify-center rounded-2xl border border-line bg-surface-2 leading-tight text-fg transition-colors hover:border-accent-line hover:bg-accent-soft active:scale-95 disabled:opacity-60"
          >
            {/* Nome acessível = texto visível ("Registrar 200 ml Copo"), como pede a WCAG 2.5.3. */}
            <span className="sr-only">Registrar </span>
            <span className="flex items-center gap-1 text-[13px] font-semibold">
              <Droplet className="size-3.5 text-accent" aria-hidden /> {c.ml} ml
            </span>
            <span className="max-w-full truncate px-1 text-[10.5px] text-dim">{c.label}</span>
          </button>
        ))}
      </div>
      {queued > 0 && (
        <p className="mt-2 text-xs text-warn" role="status">
          {(queued / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L aguardando conexão para sincronizar.
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <VoiceWaterButton containers={list} onAdded={(ml) => startTransition(() => add(ml))} className="flex-1" />
        {value > 0 && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await undoLastWater();
                if (result.ok) toast.success(result.message);
                else toast.error(result.error);
              })
            }
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-line text-sm font-medium text-muted transition-colors hover:text-fg disabled:opacity-60"
          >
            <Undo2 className="size-4" /> Desfazer último
          </button>
        )}
      </div>
    </div>
  );
}
