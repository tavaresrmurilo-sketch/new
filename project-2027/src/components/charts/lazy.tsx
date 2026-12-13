"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { BarSeries as BarSeriesComponent } from "./bar-series";
import type { LineSeries as LineSeriesComponent } from "./line-series";

/**
 * Gráficos carregados sob demanda: a biblioteca de gráficos (a maior parte do JavaScript das telas
 * de evolução) só é baixada quando a tela mostra um gráfico. O espaço fica reservado com a altura
 * do gráfico, então a página não "pula" quando ele aparece.
 */
const Placeholder = () => <div aria-hidden className="skeleton h-full w-full rounded-2xl" />;

const BarSeriesLazy = dynamic(() => import("./bar-series").then((mod) => mod.BarSeries), { ssr: false, loading: Placeholder });
const LineSeriesLazy = dynamic(() => import("./line-series").then((mod) => mod.LineSeries), { ssr: false, loading: Placeholder });

export function BarSeries(props: ComponentProps<typeof BarSeriesComponent>) {
  return (
    <div style={{ minHeight: props.height ?? 200 }}>
      <BarSeriesLazy {...props} />
    </div>
  );
}

export function LineSeries(props: ComponentProps<typeof LineSeriesComponent>) {
  return (
    <div style={{ minHeight: props.height ?? 220 }}>
      <LineSeriesLazy {...props} />
    </div>
  );
}
