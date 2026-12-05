export const PLAN_COLOR_VAR: Record<string, string> = {
  blue: "#2f7cff",
  cyan: "#2ad1f4",
  violet: "#9887ef",
  amber: "#ffb224",
  green: "#34d27b",
  rose: "#ff6b8b",
};

export const PLAN_COLOR_OPTIONS = [
  { value: "blue", label: "Azul" },
  { value: "cyan", label: "Ciano" },
  { value: "violet", label: "Violeta" },
  { value: "amber", label: "Âmbar" },
  { value: "green", label: "Verde" },
  { value: "rose", label: "Rosa" },
];

export function planColor(color: string): string {
  return PLAN_COLOR_VAR[color] ?? PLAN_COLOR_VAR.blue;
}
