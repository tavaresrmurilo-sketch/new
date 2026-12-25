"use client";

import { AnimatePresence, m } from "framer-motion";
import { WaterTracker } from "@/components/features/water-tracker";
import { SheetButton } from "@/components/ui/sheet";
import { DropIcon, PlusIcon } from "@/components/ui/symbols";
import { liters, useWater } from "@/lib/client/use-water";
import { cn } from "@/lib/cn";
import { DEFAULT_WATER_CONTAINERS, type WaterContainer } from "@/lib/hydration";
import { panel, panelAction, panelLine, panelTile, panelTitle, panelTop } from "./panel";

/**
 * Água no alto da tela: quanto da meta já foi e o copo de sempre em um toque (com ou sem internet). Tocar na
 * parte de cima abre as outras quantidades, o registro por voz e o "desfazer".
 */
export function WaterPanel({ total, goal, containers }: { total: number; goal: number; containers: WaterContainer[] }) {
  const { value, ratio, queued, pending, burst, register } = useWater(total, goal, { undoToast: true });
  const usual = containers[0] ?? DEFAULT_WATER_CONTAINERS[0]!;
  const percent = Math.round(ratio * 100);
  const line = queued > 0 ? `${liters(queued)} L a enviar` : ratio >= 1 ? "Meta batida" : "Registro de hoje";
  return (
    <section aria-label="Água" className={`${panel} border-card-line`}>
      <div className={panelTop}>
        <span className={`${panelTile} u-w-111 bg-tile-water text-accent`} aria-hidden>
          <DropIcon className="u-size-72" />
        </span>
        <div className="u-ml-22 u-pt-3 min-w-0 max-[350px]:u-ml-12">
          <h3 className={panelTitle}>Água</h3>
          <p className={cn(panelLine, queued > 0 && "text-warn", queued === 0 && ratio >= 1 && "text-ok")} aria-live="polite">
            {line}
          </p>
        </div>
      </div>
      <div className="u-mt-32 u-ml-25 u-mr-23 relative">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, percent)}
          aria-label={`Água de hoje: ${percent}% da meta, ${liters(value)} de ${liters(goal)} litros`}
          className="u-h-22 overflow-hidden rounded-full bg-surface-4"
        >
          <div className="bar-fill transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.min(100, percent)}%` }} />
        </div>
        <AnimatePresence>
          {burst && (
            <m.span
              key={burst.id}
              aria-hidden
              initial={{ opacity: 0, y: 6, scale: 0.9 }}
              animate={{ opacity: 1, y: -4, scale: 1 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="num pointer-events-none absolute -top-6 right-0 whitespace-nowrap rounded-lg bg-accent px-1.5 py-0.5 text-[13px] font-bold leading-tight text-white"
            >
              +{burst.ml} ml
            </m.span>
          )}
        </AnimatePresence>
      </div>
      <SheetButton title="Água de hoje" ariaLabel="Outras quantidades de água" variant="ghost" className="absolute inset-x-0 top-0 h-[calc(204*var(--u))] rounded-none bg-transparent hover:bg-accent/5 active:scale-100">
        <WaterTracker total={total} goal={goal} containers={containers} />
      </SheetButton>
      <button type="button" disabled={pending} onClick={() => register(usual.ml)} aria-label={`Registrar ${usual.ml} ml de água (${usual.label})`} className={cn(panelAction, "u-gap-12 hover:bg-leaf/5 disabled:opacity-60")}>
        <PlusIcon className="u-size-30" />
        Registrar
      </button>
    </section>
  );
}
