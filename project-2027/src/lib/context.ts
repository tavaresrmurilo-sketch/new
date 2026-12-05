import "server-only";
import { cache } from "react";
import { requireProfile } from "@/lib/auth/session";
import { zonedNow } from "@/lib/dates";

/** Usuário, perfil e "agora" no fuso do atleta — uma vez por requisição. */
export const getContext = cache(async () => {
  const { user, profile } = await requireProfile();
  const now = zonedNow(profile.timezone);
  return { user, profile, now, today: now.date, tz: profile.timezone };
});

export type AppContext = Awaited<ReturnType<typeof getContext>>;
