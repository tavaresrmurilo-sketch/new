"use client";

import { useEffect, useState, type ComponentProps, type ComponentType } from "react";
import type { BarSeries as BarSeriesComponent } from "./bar-series";
import type { LineSeries as LineSeriesComponent } from "./line-series";

/**
 * Gráficos carregados sob demanda: a biblioteca de gráficos (a maior parte do JavaScript das telas
 * de evolução) só é baixada quando a tela mostra um gráfico. O espaço fica reservado com a altura
 * do gráfico, então a página não "pula". Sem internet, o download falha sem derrubar a tela: aparece
 * um aviso e o gráfico carrega sozinho quando a conexão volta.
 */
function useLazyComponent<P>(load: () => Promise<ComponentType<P>>): { Component: ComponentType<P> | null; offline: boolean } {
  const [state, setState] = useState<{ Component: ComponentType<P> | null; offline: boolean }>({ Component: null, offline: false });
  useEffect(() => {
    let active = true;
    const attempt = () => {
      load()
        .then((Component) => active && setState({ Component, offline: false }))
        .catch(() => {
          if (!active) return;
          setState({ Component: null, offline: true });
          window.addEventListener("online", attempt, { once: true });
        });
    };
    attempt();
    return () => {
      active = false;
      window.removeEventListener("online", attempt);
    };
  }, [load]);
  return state;
}

const loadBar = () => import("./bar-series").then((mod) => mod.BarSeries);
const loadLine = () => import("./line-series").then((mod) => mod.LineSeries);

function LazyChart<P extends { height?: number }>({ load, props, fallbackHeight }: { load: () => Promise<ComponentType<P>>; props: P; fallbackHeight: number }) {
  const { Component, offline } = useLazyComponent(load);
  return (
    <div style={{ minHeight: props.height ?? fallbackHeight }}>
      {Component ? (
        <Component {...props} />
      ) : offline ? (
        <div className="flex h-full min-h-[inherit] items-center justify-center rounded-2xl border border-dashed border-line px-4 text-center text-xs text-dim">O gráfico aparece quando a internet voltar.</div>
      ) : (
        <div aria-hidden className="skeleton h-full min-h-[inherit] w-full rounded-2xl" />
      )}
    </div>
  );
}

export function BarSeries(props: ComponentProps<typeof BarSeriesComponent>) {
  return <LazyChart load={loadBar} props={props} fallbackHeight={200} />;
}

export function LineSeries(props: ComponentProps<typeof LineSeriesComponent>) {
  return <LazyChart load={loadLine} props={props} fallbackHeight={220} />;
}
