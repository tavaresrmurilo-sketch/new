import { SHOW_FORMER_NAME } from "@/lib/brand";
import type { Profile, UiPrefs } from "@/lib/db/schema";

/** Conta criada já com o nome novo: nasce sem o aviso da mudança. */
export const bornRenamed = (now: Date): UiPrefs => ({ renameSeenAt: now.toISOString() });

/** O aviso da mudança de nome na tela Hoje: só para quem já usava o app com o nome anterior e ainda não o fechou. */
export function wantsRenameNotice(profile: Pick<Profile, "onboardedAt" | "uiPrefs">): boolean {
  return SHOW_FORMER_NAME && profile.onboardedAt !== null && !profile.uiPrefs?.renameSeenAt;
}
