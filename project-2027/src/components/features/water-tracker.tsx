"use client";

import { AnimatePresence, m } from "framer-motion";
import { Undo2 } from "lucide-react";
import { VoiceWaterButton } from "@/components/features/voice-water-button";
import { WaterGlass } from "@/components/features/water-glass";
import { DropIcon } from "@/components/ui/symbols";
import { liters, useWater } from "@/lib/client/use-water";
import { DEFAULT_WATER_CONTAINERS, type WaterContainer } from "@/lib/hydration";

export function WaterTracker({
  total,
  goal,
  containers = DEFAULT_WATER_CONTAINERS,
  showGlass = true,
}: {
  total: number;
  goal: number;
  containers?: WaterContainer[];
  /** A tela de hidratação já tem um copo grande; ali o registro mostra só os números. */
  showGlass?: boolean;
}) {
  const { value, ratio, queued, pending, burst, register, registered, undo } = useWater(total, goal);
  const list = containers.length > 0 ? containers : DEFAULT_WATER_CONTAINERS;

  return (
    <div>
      <div className="flex items-center gap-4">
        {showGlass && (
          <div className="relative shrink-0">
            <WaterGlass ratio={ratio} size={96} label={`Copo ${Math.round(ratio * 100)}% cheio: ${liters(value)} de ${liters(goal)} litros hoje`} />
            <AnimatePresence>
              {burst && (
                <m.span
                  key={burst.id}
                  aria-hidden
                  initial={{ opacity: 0, y: 6, scale: 0.9 }}
                  animate={{ opacity: 1, y: -12, scale: 1 }}
                  exit={{ opacity: 0, y: -26 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl bg-accent px-2 py-0.5 text-xs font-bold text-white shadow"
                >
                  +{burst.ml} ml
                </m.span>
              )}
            </AnimatePresence>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline gap-1.5">
            <span className="num text-4xl font-bold leading-none text-fg">{liters(value)}</span>
            <span className="text-sm text-muted">de {liters(goal)} L</span>
          </p>
          <p className={ratio >= 1 ? "mt-1.5 text-xs font-semibold text-ok" : "mt-1.5 text-xs font-semibold text-muted"} aria-live="polite">
            {ratio >= 1 ? "Meta do dia batida" : `${Math.round(ratio * 100)}% da meta · faltam ${liters(Math.max(0, goal - value))} L`}
          </p>
        </div>
      </div>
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
              <DropIcon className="size-3.5 text-accent" aria-hidden /> {c.ml} ml
            </span>
            <span className="max-w-full truncate px-1 text-xs text-dim">{c.label}</span>
          </button>
        ))}
      </div>
      {queued > 0 && (
        <p className="mt-2 text-xs text-warn" role="status">
          {(queued / 1000).toLocaleString("pt-BR", {
            maximumFractionDigits: 2,
          })}{" "}
          L aguardando conexão para sincronizar.
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <VoiceWaterButton
          containers={list}
          onAdded={registered}
          className="flex-1"
        />
        {value > 0 && (
          <button
            type="button"
            disabled={pending}
            onClick={undo}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-line text-sm font-medium text-muted transition-colors hover:text-fg disabled:opacity-60"
          >
            <Undo2 className="size-4" /> Desfazer último
          </button>
        )}
      </div>
    </div>
  );
}
