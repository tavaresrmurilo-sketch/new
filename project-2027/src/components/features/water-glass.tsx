"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { queuedOfflineMl, subscribeWaterQueue } from "@/lib/client/water-queue";

/**
 * Copo que enche conforme a água do dia, com uma onda suave na superfície. A altura anima ao
 * registrar; com "reduzir movimento" ativado, muda sem animação e sem onda.
 */
export function WaterGlass({ ratio, label, size = 160 }: { ratio: number; label: string; size?: number }) {
  const clipId = `glass-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [shown, setShown] = useState(0);
  const target = Math.max(0, Math.min(1, ratio));
  useEffect(() => {
    // Começa vazio e enche até o valor atual (também anima quando o valor muda).
    const t = requestAnimationFrame(() => setShown(target));
    return () => cancelAnimationFrame(t);
  }, [target]);
  const top = 18;
  const bottom = 186;
  const level = bottom - (bottom - top) * shown;
  return (
    <svg viewBox="0 0 140 200" width={size * 0.7} height={size} role="img" aria-label={label} className="mx-auto block">
      <defs>
        <clipPath id={clipId}>
          <path d="M20 14 L120 14 L108 186 Q107 194 99 194 L41 194 Q33 194 32 186 Z" />
        </clipPath>
        <linearGradient id={`${clipId}-water`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--color-accent-bright)", stopOpacity: 0.95 }} />
          <stop offset="1" style={{ stopColor: "var(--color-accent-deep)", stopOpacity: 0.95 }} />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="140" height="200" style={{ fill: "var(--color-surface-2)" }} />
        <g className="transition-transform duration-700 ease-out motion-reduce:transition-none" style={{ transform: `translateY(${level - top}px)` }}>
          <path
            className="water-wave motion-reduce:animate-none"
            d={`M-140 ${top} Q-105 ${top - 6} -70 ${top} T0 ${top} T70 ${top} T140 ${top} T210 ${top} T280 ${top} V220 H-140 Z`}
            style={{ fill: `url(#${clipId}-water)` }}
          />
        </g>
      </g>
      <path d="M20 14 L120 14 L108 186 Q107 194 99 194 L41 194 Q33 194 32 186 Z" fill="none" style={{ stroke: "var(--color-line-strong)" }} strokeWidth="3" strokeLinejoin="round" />
      <path d="M30 30 L36 170" style={{ stroke: "rgb(255 255 255 / 0.12)" }} strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

const liters = (ml: number) => (ml / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Copo da tela de hidratação: inclui a água registrada sem internet que ainda vai sincronizar. */
export function LiveWaterGlass({ total, goal, size }: { total: number; goal: number; size?: number }) {
  const queued = useSyncExternalStore(subscribeWaterQueue, () => queuedOfflineMl(), () => 0);
  const value = total + queued;
  const ratio = goal > 0 ? value / goal : 0;
  return <WaterGlass ratio={ratio} size={size} label={`Copo ${Math.round(ratio * 100)}% cheio: ${liters(value)} de ${liters(goal)} litros hoje`} />;
}
