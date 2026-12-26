import "server-only";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE, type ThemeChoice } from "./theme";

/** A aparência que a pessoa escolheu neste aparelho (Ajustes › Aparência). */
export async function currentTheme(): Promise<ThemeChoice> {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}
