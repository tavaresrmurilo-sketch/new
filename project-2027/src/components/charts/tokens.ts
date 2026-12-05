/**
 * Tokens de gráfico (tema escuro, superfície #0b0c0e). Paleta categórica validada com
 * o validador de paleta (CVD e contraste): azul elétrico, laranja e verde-água, nesta ordem.
 */
export const CHART = {
  surface: "#0b0c0e",
  grid: "#1d1f23",
  axis: "#34373d",
  ink: "#f4f5f7",
  inkMuted: "#9ba1ab",
  deemphasis: "#3a3f47",
  series: ["#2f7cff", "#e76624", "#00a888"] as const,
  band: "rgb(47 124 255 / 0.08)",
};

export const axisTick = { fill: CHART.inkMuted, fontSize: 11, fontFamily: "var(--font-barlow)" };
