/** Aparência do app: claro (o fundo branco da identidade, padrão), escuro ou automático (segue o aparelho). */
export type ThemeChoice = "escuro" | "claro" | "auto";

export const THEME_COOKIE = "p27_tema";

/** Cor da barra do navegador em cada tema: a mesma do fundo das telas (globals.css). */
export const THEME_COLOR = { claro: "#ffffff", escuro: "#071224" } as const;

export const THEME_OPTIONS: Array<{ value: ThemeChoice; label: string }> = [
  { value: "claro", label: "Claro" },
  { value: "escuro", label: "Escuro" },
  { value: "auto", label: "Automático" },
];

export function parseTheme(value: string | undefined | null): ThemeChoice {
  return value === "escuro" || value === "auto" ? value : "claro";
}
