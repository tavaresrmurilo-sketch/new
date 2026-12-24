"use client";

import { DataTable } from "./data-table";
import { formatValue, withUnit, type Unit, type ValueFormat } from "./formats";
import { ChartNote, Plot, plotHeight } from "./plot";
import { axisOf, depthOf, slotsOf } from "./scale";
import { CHART } from "./tokens";

export type BarDatum = { label: string; value: number | null; full?: string; emphasis?: boolean };

/** Barras de uma série (magnitude). Opcionalmente destaca uma barra e mostra uma faixa ou linha de referência. */
export function BarSeries({
  data,
  height = 200,
  unit,
  format = "int",
  axisFormat,
  band,
  line,
  emphasisMode = false,
  tableCaption,
  yDomain,
}: {
  data: BarDatum[];
  height?: number;
  unit?: Unit;
  /** Formato dos valores ao tocar numa barra e na tabela. */
  format?: ValueFormat;
  /** Formato do eixo (padrão: o mesmo de `format`). */
  axisFormat?: ValueFormat;
  band?: { from: number; to: number; label?: string };
  line?: { y: number; label?: string };
  emphasisMode?: boolean;
  tableCaption: string;
  yDomain?: [number, number | "auto"];
}) {
  const values = [...data.map((d) => d.value ?? 0), ...(band ? [band.to] : []), ...(line ? [line.y] : [])];
  const axis = axisOf(values, { from: yDomain?.[0] ?? 0, to: typeof yDomain?.[1] === "number" ? yDomain[1] : undefined, integer: true });
  const inner = plotHeight(height);
  const color = (d: BarDatum) => (emphasisMode && !d.emphasis ? CHART.off : CHART.series[0]);
  return (
    <div>
      <Plot
        height={height}
        axis={axis}
        tick={(v) => formatValue(v, axisFormat ?? format)}
        positions={slotsOf(data.length)}
        labels={data.map((d) => d.label)}
        tips={data.map((d) => ({ title: d.full ?? d.label, rows: [{ value: d.value === null ? "Sem registro" : withUnit(d.value, format, unit) }] }))}
        caption={tableCaption}
        cursor="coluna"
        band={band}
        line={line}
      >
        <div className="absolute inset-0 flex items-end">
          {data.map((d, i) => (
            <span key={i} className="flex min-w-0 flex-1 justify-center">
              {d.value !== null && d.value > 0 && (
                <span className="bar-grow block w-[72%] max-w-6 rounded-t" style={{ height: Math.max(2, (1 - depthOf(axis, d.value)) * inner), background: color(d) }} />
              )}
            </span>
          ))}
        </div>
      </Plot>
      {band?.label && <ChartNote mark="faixa">{band.label}</ChartNote>}
      {line?.label && <ChartNote mark="linha">{line.label}</ChartNote>}
      <DataTable
        caption={tableCaption}
        columns={["Período", unit ? `Valor (${typeof unit === "string" ? unit.trim() : unit[1]})` : "Valor"]}
        rows={data.map((d) => [d.full ?? d.label, d.value === null ? "—" : formatValue(d.value, format)])}
      />
    </div>
  );
}
