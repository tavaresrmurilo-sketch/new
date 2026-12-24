"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { depthOf, labelsThatFit, type Axis } from "./scale";
import { CHART } from "./tokens";

/** O que aparece ao tocar num ponto: o valor primeiro (forte), o nome da série depois. */
export type Tip = { title: string; rows: Array<{ value: string; name?: string; color?: string }> };

const TOP = 14;
const BOTTOM = 24;
export const plotHeight = (height: number) => height - TOP - BOTTOM;

/**
 * Moldura dos gráficos: eixos, grade, faixa e linha de referência, e a leitura de um ponto por toque,
 * mouse ou teclado (setas). Tudo em HTML e SVG comuns: sai pronto do servidor, sem biblioteca, e
 * continua visível sem internet e sem JavaScript.
 */
export function Plot({
  height,
  axis,
  tick,
  positions,
  labels,
  tips,
  caption,
  cursor,
  band,
  line,
  right = 8,
  children,
}: {
  height: number;
  axis: Axis;
  tick: (value: number) => string;
  /** Posição de cada ponto (0 a 1) e o rótulo no eixo. */
  positions: number[];
  labels: string[];
  tips: Tip[];
  caption: string;
  cursor: "linha" | "coluna";
  band?: { from: number; to: number };
  line?: { y: number };
  right?: number;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const inner = plotHeight(height);
  const y = (v: number) => depthOf(axis, v) * inner;
  const ticks = axis.ticks.map(tick);
  const gutter = Math.max(20, Math.max(...ticks.map((t) => t.length)) * 6.2 + 8);
  const rooms = labelsThatFit(positions, labels);
  const open = at !== null;

  // Toque fora do gráfico fecha a leitura (no celular não existe "tirar o mouse").
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setAt(null);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function point(e: ReactPointerEvent) {
    const area = box.current!.getBoundingClientRect();
    const f = (e.clientX - area.left) / area.width;
    let best = 0;
    for (let i = 1; i < positions.length; i++) if (Math.abs(positions[i]! - f) < Math.abs(positions[best]! - f)) best = i;
    setAt(best);
  }

  function key(e: KeyboardEvent) {
    const last = positions.length - 1;
    const next = { ArrowRight: Math.min(last, (at ?? -1) + 1), ArrowLeft: Math.max(0, (at ?? last + 1) - 1), Home: 0, End: last }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      setAt(next);
    } else if (e.key === "Escape") setAt(null);
  }

  const x = open ? (positions[at] ?? 0) : 0;
  const tip = open ? tips[at] : undefined;
  const slot = 100 / Math.max(1, positions.length);
  return (
    <div className="@container relative select-none" style={{ height }}>
      {axis.ticks.map((t, i) => (
        <span key={t} aria-hidden>
          <span className="absolute left-0 -translate-y-1/2 pr-2 text-right text-[11px] leading-none tabular-nums text-muted" style={{ top: TOP + y(t), width: gutter }}>
            {ticks[i]}
          </span>
          <span className="absolute h-px" style={{ top: TOP + y(t), left: gutter, right, background: i === 0 ? CHART.axis : CHART.grid }} />
        </span>
      ))}
      <div
        ref={box}
        role="img"
        aria-label={caption}
        tabIndex={positions.length > 0 ? 0 : undefined}
        className="absolute touch-pan-y rounded-sm outline-offset-4"
        style={{ left: gutter, right, top: TOP, height: inner }}
        onPointerDown={point}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons > 0) && point(e)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
        onKeyDown={key}
        onBlur={() => setAt(null)}
      >
        {band && <span className="absolute inset-x-0" style={{ top: y(band.to), height: y(band.from) - y(band.to), background: CHART.band }} />}
        {open && cursor === "coluna" && <span className="absolute inset-y-0 rounded-md bg-line" style={{ left: `${x * 100 - slot / 2}%`, width: `${slot}%` }} />}
        {children}
        {line && (
          <svg className="pointer-events-none absolute inset-x-0 h-[2px] w-full overflow-visible" style={{ top: y(line.y) }} aria-hidden>
            <line x1="0" x2="100%" y1="0" y2="0" stroke="var(--color-muted)" strokeWidth="1.5" strokeDasharray="6 4" />
          </svg>
        )}
        {open && cursor === "linha" && <span className="pointer-events-none absolute inset-y-0 w-px bg-muted" style={{ left: `${x * 100}%` }} />}
      </div>
      <div aria-hidden className="absolute" style={{ left: gutter, right, top: TOP + inner, height: BOTTOM }}>
        {labels.map((l, i) =>
          rooms[i] === "nunca" ? null : (
            <span
              key={i}
              className={cn("absolute top-2 whitespace-nowrap text-[11px] leading-none text-muted", rooms[i] === "largo" && "hidden @md:block")}
              // O rótulo fica centrado no ponto, sem passar das bordas (o primeiro encosta à esquerda; o último, à direita).
              style={edgeAware(positions[i]!, l)}
            >
              {l}
            </span>
          ),
        )}
      </div>
      {/* Fica acima do gráfico (o dedo não cobre) e nunca sai do cartão: os dois lados dividem a sobra. */}
      <div aria-live="polite" className="pointer-events-none absolute z-10 flex" style={{ left: 0, right: 0, bottom: height - TOP + 6 }}>
        {tip && (
          <>
            <span style={{ flexGrow: x }} />
            <div className="shrink-0 rounded-xl border border-line-strong bg-surface-2 px-3 py-2 shadow-xl">
              <p className="text-[11px] font-medium text-muted">{tip.title}</p>
              <ul className="mt-1 space-y-0.5">
                {tip.rows.map((r, i) => (
                  <li key={i} className="flex items-center gap-2">
                    {r.color && <span className="h-0.5 w-3 rounded-full" style={{ background: r.color }} aria-hidden />}
                    <span className="num text-[15px] font-bold leading-tight text-fg">{r.value}</span>
                    {r.name && <span className="text-xs text-muted">{r.name}</span>}
                  </li>
                ))}
              </ul>
            </div>
            <span style={{ flexGrow: 1 - x }} />
          </>
        )}
      </div>
    </div>
  );
}

function edgeAware(position: number, label: string) {
  const half = `${label.length * 3}px`;
  if (position === 0) return { left: 0 };
  if (position === 1) return { right: 0 };
  return { left: `clamp(${half}, ${position * 100}%, calc(100% - ${half}))`, transform: "translateX(-50%)" };
}

/** Explicação da faixa ou da linha de referência, com a mesma marca do gráfico. */
export function ChartNote({ mark, children }: { mark: "faixa" | "linha"; children: ReactNode }) {
  return (
    <p className="mt-2 flex items-center gap-2 text-[11px] text-muted">
      {mark === "faixa" ? (
        <span className="inline-block h-2.5 w-4 rounded-sm bg-accent-line" aria-hidden />
      ) : (
        <svg className="h-[2px] w-4 shrink-0" aria-hidden>
          <line x1="0" x2="16" y1="1" y2="1" stroke="var(--color-muted)" strokeWidth="1.5" strokeDasharray="6 4" />
        </svg>
      )}
      {children}
    </p>
  );
}
