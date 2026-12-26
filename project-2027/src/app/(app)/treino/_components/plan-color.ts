/** Cor de cada ficha, à escolha da pessoa. Os tons ficam no tema (globals.css), legíveis no claro e no escuro. */
export const PLAN_COLOR_OPTIONS = [
  { value: "blue", label: "Azul" },
  { value: "green", label: "Verde" },
  { value: "cyan", label: "Petróleo" },
  { value: "amber", label: "Dourado" },
  { value: "violet", label: "Violeta" },
  { value: "rose", label: "Rosa" },
];

const KNOWN = new Set(PLAN_COLOR_OPTIONS.map((c) => c.value));

export function planColor(color: string): string {
  return `var(--plan-${KNOWN.has(color) ? color : "blue"})`;
}
