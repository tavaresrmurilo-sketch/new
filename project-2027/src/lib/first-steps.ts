import type { Profile } from "@/lib/db/schema";

/** Por quantos dias depois do cadastro os primeiros passos aparecem na tela Hoje. */
export const FIRST_STEPS_DAYS = 14;

/**
 * O roteiro na tela Hoje é para quem está chegando: some sozinho depois de duas semanas, quando a
 * pessoa oculta ou quando termina. Ele continua sempre em Ajuda.
 */
export function wantsFirstSteps(profile: Pick<Profile, "onboardedAt" | "uiPrefs">, nowMs: number): boolean {
  if (profile.uiPrefs?.firstStepsHiddenAt || !profile.onboardedAt) return false;
  return nowMs - profile.onboardedAt.getTime() < FIRST_STEPS_DAYS * 86_400_000;
}
