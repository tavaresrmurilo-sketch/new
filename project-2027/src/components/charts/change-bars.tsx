import type { ReactNode } from "react";
import { decimalText } from "@/lib/number";
import { CHART } from "./tokens";

export type ChangeBar = { key: string; name: ReactNode; percent: number; detail: string };

const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${decimalText(Math.abs(v), 1)}%`;

/** Quanto cada item mudou (%), para cima ou para baixo de zero. A escala nunca é menor que 10%: mudança pequena parece pequena. */
export function ChangeBars({ items }: { items: ChangeBar[] }) {
  const up = Math.max(0, ...items.map((i) => i.percent));
  const down = Math.max(0, ...items.map((i) => -i.percent));
  const grow = Math.max(10 / (up + down || 10), 1);
  const [left, right] = [down * grow, up * grow || (down ? 0 : 10)];
  const zero = (left / (left + right)) * 100;
  return (
    <ul className="space-y-3.5">
      {items.map((i) => (
        <li key={i.key}>
          <p className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium text-fg">{i.name}</span>
            <span className="num shrink-0 text-[15px] font-bold text-fg">{signed(i.percent)}</span>
          </p>
          <div className="relative mt-1.5 h-2" aria-hidden>
            <span className="absolute inset-x-0 top-1/2 h-px" style={{ background: CHART.grid }} />
            {i.percent !== 0 && (
              <span
                className={i.percent > 0 ? "progress-grow absolute inset-y-0 rounded-r" : "absolute inset-y-0 rounded-l"}
                style={{
                  left: `${i.percent > 0 ? zero : zero + (i.percent / (left + right)) * 100}%`,
                  width: `${(Math.abs(i.percent) / (left + right)) * 100}%`,
                  background: i.percent > 0 ? CHART.series[0] : CHART.down,
                }}
              />
            )}
            <span className="absolute -inset-y-0.5 w-px" style={{ left: `${zero}%`, background: CHART.axis }} />
          </div>
          <p className="mt-1 text-xs text-dim">{i.detail}</p>
        </li>
      ))}
    </ul>
  );
}
