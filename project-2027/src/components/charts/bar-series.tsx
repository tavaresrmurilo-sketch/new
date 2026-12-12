"use client";

import { Bar, BarChart, CartesianGrid, Cell, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "./chart-tooltip";
import { axisTick, CHART } from "./tokens";
import { DataTable } from "./data-table";
import { formatValue, type ValueFormat } from "./formats";

export type BarDatum = { label: string; value: number | null; full?: string; emphasis?: boolean };

/** Barras de uma série (magnitude). Opcionalmente destaca uma barra e mostra uma faixa de referência. */
export function BarSeries({
  data,
  height = 200,
  unit,
  format: formatName = "int",
  axisFormat,
  band,
  line,
  emphasisMode = false,
  tableCaption,
  yDomain,
}: {
  data: BarDatum[];
  height?: number;
  unit?: string;
  /** Formato dos valores no tooltip e na tabela. */
  format?: ValueFormat;
  /** Formato do eixo Y (padrão: o mesmo de `format`). */
  axisFormat?: ValueFormat;
  band?: { from: number; to: number; label?: string };
  line?: { y: number; label?: string };
  emphasisMode?: boolean;
  tableCaption: string;
  yDomain?: [number, number | "auto"];
}) {
  const format = (v: number) => formatValue(v, formatName);
  const formatAxis = (v: number) => formatValue(v, axisFormat ?? formatName);
  return (
    <div>
      <div style={{ height }} className="-ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            {band && <ReferenceArea y1={band.from} y2={band.to} fill={CHART.band} stroke="none" ifOverflow="extendDomain" />}
            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: CHART.axis }} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={40} allowDecimals={false} tickFormatter={(v: number) => formatAxis(v)} domain={yDomain ?? [0, "auto"]} />
            {line && <ReferenceLine y={line.y} stroke={CHART.inkMuted} strokeDasharray="0" strokeWidth={1} ifOverflow="extendDomain" />}
            <Tooltip
              cursor={{ fill: "rgb(255 255 255 / 0.04)" }}
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  payload={props.payload as never}
                  label={(props.payload?.[0]?.payload as BarDatum | undefined)?.full ?? props.label}
                  format={(v) => `${format(v)}${unit ? ` ${unit}` : ""}`}
                  showKeys={false}
                />
              )}
            />
            <Bar dataKey="value" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive animationDuration={700}>
              {data.map((d, i) => (
                <Cell key={i} fill={emphasisMode && !d.emphasis ? CHART.deemphasis : CHART.series[0]} />
              ))}
            </Bar>
          </BarChart>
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
        columns={["Período", unit ? `Valor (${unit})` : "Valor"]}
        rows={data.map((d) => [d.full ?? d.label, d.value === null ? "—" : format(d.value)])}
      />
    </div>
  );
}
