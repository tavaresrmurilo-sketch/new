"use client";

import { DataTable } from "./data-table";
import { formatLabel, formatValue, withUnit, type LabelFormat, type Unit, type ValueFormat } from "./formats";
import { ChartNote, Plot, plotHeight } from "./plot";
import { axisOf, depthOf, positionsOf, smoothPath } from "./scale";
import { CHART } from "./tokens";

export type LineSeriesDef = { key: string; label: string };

/** Linhas (tendência no tempo) para 1 a 3 séries, com a leitura de todas as séries no mesmo ponto. */
export function LineSeries({
  data,
  xKey,
  xFormat = "raw",
  series,
  height = 220,
  format = "decimal",
  unit,
  band,
  line,
  tableCaption,
  yDomain,
}: {
  data: Array<Record<string, string | number | null>>;
  xKey: string;
  xFormat?: LabelFormat;
  series: LineSeriesDef[];
  height?: number;
  format?: ValueFormat;
  unit?: Unit;
  band?: { from: number; to: number; label?: string };
  line?: { y: number; label?: string };
  tableCaption: string;
  yDomain?: [number | "auto", number | "auto"];
}) {
  const at = data.map((d) => String(d[xKey]));
  const labels = at.map((v) => formatLabel(v, xFormat));
  const positions = positionsOf(at);
  const value = (d: (typeof data)[number], key: string) => (typeof d[key] === "number" ? (d[key] as number) : null);
  const values = data.flatMap((d) => series.flatMap((s) => value(d, s.key) ?? []));
  const fixed = (end: number | "auto" | undefined) => (typeof end === "number" ? end : undefined);
  const axis = axisOf([...values, ...(band ? [band.from, band.to] : []), ...(line ? [line.y] : [])], {
    from: fixed(yDomain?.[0]),
    to: fixed(yDomain?.[1]),
    integer: format === "int" || format === "percent",
  });
  const inner = plotHeight(height);
  const single = series.length === 1;
  const drawn = series.map((s, i) => ({
    ...s,
    color: CHART.series[i]!,
    // Um dia sem registro não interrompe a linha: ela liga os dias registrados.
    points: data.flatMap((d, n) => {
      const v = value(d, s.key);
      return v === null ? [] : [{ x: positions[n]! * 100, y: depthOf(axis, v) * inner, v }];
    }),
  }));
  const last = drawn[0]?.points.at(-1);
  return (
    <div>
      {!single && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1" aria-label="Legenda">
          {drawn.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5 text-xs text-muted">
              <span className="h-0.5 w-4 rounded-full" style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <Plot
        height={height}
        axis={axis}
        tick={(v) => formatValue(v, format)}
        positions={positions}
        labels={labels}
        tips={data.map((d, n) => ({
          title: labels[n]!,
          rows: drawn.map((s) => {
            const v = value(d, s.key);
            return { value: v === null ? "Sem registro" : withUnit(v, format, unit), ...(single ? {} : { name: s.label, color: s.color }) };
          }),
        }))}
        caption={tableCaption}
        cursor="linha"
        band={band}
        line={line}
        right={single ? 44 : 10}
      >
        <div className="line-draw absolute inset-0">
          <svg className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 100 ${inner}`} preserveAspectRatio="none" aria-hidden>
            {drawn.map((s) => (
              <path key={s.key} d={smoothPath(s.points)} fill="none" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {/* Pontos em HTML: o desenho estica com a largura, e os pontos continuam redondos. */}
          {drawn.map((s) =>
            (s.points.length <= 16 ? s.points : s.points.slice(-1)).map((p, n) => (
              <span
                key={`${s.key}-${n}`}
                className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
                style={{ left: `${p.x}%`, top: p.y, background: s.color }}
              />
            )),
          )}
        </div>
        {single && last && (
          <span className="num pointer-events-none absolute -translate-y-1/2 pl-2.5 text-xs font-bold leading-none text-fg" style={{ left: `${last.x}%`, top: last.y }}>
            {formatValue(last.v, format)}
          </span>
        )}
      </Plot>
      {band?.label && <ChartNote mark="faixa">{band.label}</ChartNote>}
      {line?.label && <ChartNote mark="linha">{line.label}</ChartNote>}
      <DataTable
        caption={tableCaption}
        columns={["Data", ...series.map((s) => s.label)]}
        rows={data.map((d, n) => [labels[n]!, ...series.map((s) => (value(d, s.key) === null ? "—" : formatValue(value(d, s.key)!, format)))])}
      />
    </div>
  );
}
