"use client";

import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "./chart-tooltip";
import { DataTable } from "./data-table";
import { formatLabel, formatValue, type LabelFormat, type ValueFormat } from "./formats";
import { axisTick, CHART } from "./tokens";

export type LineSeriesDef = { key: string; label: string };

/** Linhas (tendência no tempo) para 1 a 3 séries, com mira vertical e tooltip único. */
export function LineSeries({
  data,
  xKey,
  xFormat: xFormatName = "raw",
  series,
  height = 220,
  format: formatName = "decimal",
  unit,
  band,
  tableCaption,
  yDomain,
}: {
  data: Array<Record<string, string | number | null>>;
  xKey: string;
  xFormat?: LabelFormat;
  series: LineSeriesDef[];
  height?: number;
  format?: ValueFormat;
  unit?: string;
  band?: { from: number; to: number; label?: string };
  tableCaption: string;
  yDomain?: [number | "auto" | "dataMin", number | "auto" | "dataMax"];
}) {
  const format = (v: number) => formatValue(v, formatName);
  const xFormat = (v: string) => formatLabel(v, xFormatName);
  const showDots = data.length <= 16;
  const last = data.length - 1;
  return (
    <div>
      {series.length > 1 && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1" aria-label="Legenda">
          {series.map((s, i) => (
            <li key={s.key} className="flex items-center gap-1.5 text-xs text-muted">
              <span className="h-0.5 w-4 rounded-full" style={{ background: CHART.series[i] }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div style={{ height }} className="-ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: series.length === 1 ? 44 : 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            {band && <ReferenceArea y1={band.from} y2={band.to} fill={CHART.band} stroke="none" ifOverflow="extendDomain" />}
            <XAxis
              dataKey={xKey}
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: CHART.axis }}
              tickFormatter={(v: string) => xFormat(String(v))}
              interval="preserveStartEnd"
              minTickGap={16}
            />
            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              width={44}
              tickFormatter={(v: number) => format(v)}
              domain={yDomain ?? ["auto", "auto"]}
            />
            <Tooltip
              cursor={{ stroke: CHART.inkMuted, strokeWidth: 1 }}
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  payload={props.payload as never}
                  label={props.label as string}
                  labelFormat={xFormat}
                  format={(v) => `${format(v)}${unit ? ` ${unit}` : ""}`}
                />
              )}
            />
            {series.map((s, i) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={CHART.series[i]}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                connectNulls
                isAnimationActive
                animationDuration={800}
                dot={showDots ? { r: 4, fill: CHART.series[i], stroke: CHART.surface, strokeWidth: 2 } : false}
                activeDot={{ r: 6, fill: CHART.series[i], stroke: CHART.surface, strokeWidth: 2 }}
                label={
                  series.length === 1
                    ? (props: { x?: number | string; y?: number | string; index?: number; value?: unknown }) =>
                        props.index === last && typeof props.value === "number" ? (
                          <text x={Number(props.x) + 10} y={Number(props.y) + 4} fill={CHART.ink} fontSize={12} fontWeight={700} fontFamily="var(--font-barlow-condensed)">
                            {format(props.value)}
                          </text>
                        ) : (
                          <g />
                        )
                    : false
                }
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {band?.label && (
        <p className="mt-2 flex items-center gap-2 text-[11px] text-muted">
          <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: "rgb(24 170 180 / 0.25)" }} aria-hidden />
          {band.label}
        </p>
      )}
      <DataTable
        caption={tableCaption}
        columns={["Data", ...series.map((s) => s.label)]}
        rows={data.map((d) => [xFormat(String(d[xKey])), ...series.map((s) => (typeof d[s.key] === "number" ? format(d[s.key] as number) : "—"))])}
      />
    </div>
  );
}
