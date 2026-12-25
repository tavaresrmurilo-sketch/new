"use client";

import { AnimatePresence, m } from "framer-motion";
import { ChevronRight, Droplet, GlassWater } from "lucide-react";
import Link from "next/link";
import { WaterTracker } from "@/components/features/water-tracker";
import { ProgressRing } from "@/components/ui/progress-ring";
import { SheetButton } from "@/components/ui/sheet";
import { liters, useWater } from "@/lib/client/use-water";
import { DEFAULT_WATER_CONTAINERS, type WaterContainer } from "@/lib/hydration";
import { panel, panelMain, panelMore } from "./panel";

/** Água no alto da tela: quanto já foi, quanto falta e o copo de sempre em um toque (com ou sem internet). */
export function WaterPanel({ total, goal, containers }: { total: number; goal: number; containers: WaterContainer[] }) {
  const { value, ratio, queued, pending, burst, register } = useWater(total, goal);
  const main = containers[0] ?? DEFAULT_WATER_CONTAINERS[0]!;
  const reached = ratio >= 1;
  return (
    <section aria-label="Água" className={panel}>
      <Link href="/nutricao/agua" className="-m-1 flex min-h-9 items-center gap-1.5 rounded-lg p-1 text-[15px] font-bold text-accent-bright max-[359px]:gap-1">
        <Droplet className="size-4 shrink-0" aria-hidden />
        Água
        <ChevronRight className="ml-auto size-4 shrink-0 text-dim max-[359px]:hidden" aria-hidden />
      </Link>
      <div className="relative mt-2 flex justify-center">
        <ProgressRing value={ratio} size={104} stroke={9} track="var(--color-accent-soft)" label={`Água de hoje: ${Math.round(ratio * 100)}% da meta, ${liters(value)} de ${liters(goal)} litros`}>
          <span className="num text-[28px] font-bold leading-none text-fg">{liters(value)}</span>
          <span className="mt-1 text-[11px] leading-none text-muted">de {liters(goal)} L</span>
        </ProgressRing>
        <AnimatePresence>
          {burst && (
            <m.span
              key={burst.id}
              aria-hidden
              initial={{ opacity: 0, y: 6, scale: 0.9 }}
              animate={{ opacity: 1, y: -10, scale: 1 }}
              exit={{ opacity: 0, y: -24 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute top-0 whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white"
            >
              +{burst.ml} ml
            </m.span>
          )}
        </AnimatePresence>
      </div>
      <p className="mt-2 min-h-4 text-center text-xs leading-4 text-muted" aria-live="polite">
        {queued > 0 ? `${liters(queued)} L esperando conexão` : reached ? <span className="font-semibold text-ok">Meta do dia batida</span> : `Faltam ${liters(Math.max(0, goal - value))} L`}
      </p>
      <div className="mt-auto flex gap-1.5 pt-3">
        <button type="button" disabled={pending} onClick={() => register(main.ml)} aria-label={`Registrar ${main.ml} ml de água (${main.label})`} className={`${panelMain} bg-accent bg-brand text-white hover:brightness-110`}>
          <span aria-hidden>+{main.ml} ml</span>
        </button>
        <SheetButton title="Água de hoje" ariaLabel="Outras quantidades de água" icon={<GlassWater className="size-[18px]" aria-hidden />} variant="ghost" size="icon-sm" className={panelMore}>
          <WaterTracker total={total} goal={goal} containers={containers} />
        </SheetButton>
      </div>
    </section>
  );
}
