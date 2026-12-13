"use client";

import { AnimatePresence, m } from "framer-motion";
import { Droplet, Undo2 } from "lucide-react";
import { useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { undoLastWater } from "@/app/(app)/recuperacao/actions";
import { VoiceWaterButton } from "@/components/features/voice-water-button";
import { WaterGlass } from "@/components/features/water-glass";
import { haptic } from "@/lib/client/timer";
import { queuedOfflineMl, registerWater, subscribeWaterQueue } from "@/lib/client/water-queue";
import { DEFAULT_WATER_CONTAINERS, type WaterContainer } from "@/lib/hydration";

const liters = (ml: number) => (ml / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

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
  const [pending, startTransition] = useTransition();
  const [optimistic, add] = useOptimistic(total, (state: number, amount: number) => Math.max(0, state + amount));
  // Água registrada sem internet: já aparece no total enquanto espera para ser enviada.
  const queued = useSyncExternalStore(
    subscribeWaterQueue,
    () => queuedOfflineMl(),
    () => 0,
  );
  const value = optimistic + queued;
  const ratio = goal > 0 ? value / goal : 0;
  const list = containers.length > 0 ? containers : DEFAULT_WATER_CONTAINERS;
  // "+200 ml" que sobe do copo a cada registro (some sozinho; sem animação com "reduzir movimento").
  const [burst, setBurst] = useState<{ id: number; ml: number } | null>(null);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const burstSeq = useRef(0);

  function celebrate(amount: number) {
    haptic(12);
    burstSeq.current += 1;
    const id = burstSeq.current;
    setBurst({ id, ml: amount });
    if (burstTimer.current) clearTimeout(burstTimer.current);
    burstTimer.current = setTimeout(() => setBurst((b) => (b?.id === id ? null : b)), 1100);
    if (goal > 0 && value < goal && value + amount >= goal) toast.success("Meta de água do dia batida!");
  }

  function register(amount: number) {
    celebrate(amount);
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
                  className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white shadow"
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
              <Droplet className="size-3.5 text-accent" aria-hidden /> {c.ml} ml
            </span>
            <span className="max-w-full truncate px-1 text-[10.5px] text-dim">{c.label}</span>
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
          onAdded={(ml) => {
            celebrate(ml);
            startTransition(() => add(ml));
          }}
          className="flex-1"
        />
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
