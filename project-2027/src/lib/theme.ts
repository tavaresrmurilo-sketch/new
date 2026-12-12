/** Aparência do app: escuro (padrão da identidade), claro ou automático (segue o aparelho). */
export type ThemeChoice = "escuro" | "claro" | "auto";

export const THEME_COOKIE = "p27_tema";

export const THEME_OPTIONS: Array<{ value: ThemeChoice; label: string }> = [
  { value: "escuro", label: "Escuro" },
  { value: "claro", label: "Claro" },
  { value: "auto", label: "Automático" },
];

export function parseTheme(value: string | undefined | null): ThemeChoice {
  return value === "claro" || value === "auto" ? value : "escuro";
}
