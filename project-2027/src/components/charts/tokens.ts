/**
 * Tokens de gráfico (tema escuro, superfície #0b0c0e). Paleta categórica validada com
 * o validador de paleta (faixa de luminosidade do tema escuro, CVD e contraste): turquesa (cor
 * da marca), laranja e lilás, nesta ordem.
 */
export const CHART = {
  surface: "#0b0c0e",
  grid: "#1d1f23",
  axis: "#34373d",
  ink: "#f4f5f7",
  inkMuted: "#9ba1ab",
  deemphasis: "#3a3f47",
  series: ["#18aab4", "#e76624", "#9a7cf2"] as const,
  band: "rgb(24 170 180 / 0.08)",
};

export const axisTick = { fill: CHART.inkMuted, fontSize: 11, fontFamily: "var(--font-barlow)" };
