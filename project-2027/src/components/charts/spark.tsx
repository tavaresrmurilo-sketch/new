import { depthOf, positionsOf, smoothPath, type Axis } from "./scale";
import { CHART } from "./tokens";

const HEIGHT = 34;

/** Miniatura de uma evolução, sem eixos: os números ficam no texto ao lado. */
export function Spark({ points, label }: { points: Array<{ date: string; value: number }>; label: string }) {
  const values = points.map((p) => p.value);
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  // Uma variação pequena continua parecendo pequena: a altura toda vale pelo menos 10% do valor.
  const room = Math.max(0, hi * 0.1 - (hi - lo)) / 2;
  const axis: Axis = { min: lo - room, max: hi + room || 1, ticks: [] };
  const at = positionsOf(points.map((p) => p.date));
  const line = points.map((p, i) => ({ x: at[i]! * 100, y: 4 + depthOf(axis, p.value) * (HEIGHT - 8) }));
  const last = line.at(-1)!;
  return (
    <span role="img" aria-label={label} className="relative mx-1 block" style={{ height: HEIGHT }}>
      <svg className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden>
        <path d={smoothPath(line)} fill="none" stroke={CHART.series[0]} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface" style={{ left: `${last.x}%`, top: last.y, background: CHART.series[0] }} />
    </span>
  );
}
