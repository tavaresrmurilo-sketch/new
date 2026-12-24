/**
 * Cores dos gráficos (definidas em globals.css, uma por tema). A ordem das séries é fixa: turquesa
 * (cor da marca), laranja e lilás, validadas para daltonismo e contraste nos dois temas.
 */
export const CHART = {
  series: ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"] as const,
  off: "var(--chart-off)",
  grid: "var(--chart-grid)",
  axis: "var(--chart-axis)",
  band: "var(--chart-band)",
};
