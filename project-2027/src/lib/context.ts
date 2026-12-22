import "server-only";
import { cache } from "react";
import { countAction } from "@/lib/action-quota";
import { requireProfile } from "@/lib/auth/session";
import { zonedNow } from "@/lib/dates";
import { ageGroupOf, ageOn, sleepRange } from "@/lib/profile-options";

/** Usuário, perfil, idade e "agora" no fuso da pessoa — uma vez por requisição. */
export const getContext = cache(async () => {
  const { user, profile } = await requireProfile();
  const at = new Date();
  const now = zonedNow(profile.timezone, at);
  const age = ageOn(user.birthDate, now.date);
  const ageGroup = ageGroupOf(age);
  // nowMs: o mesmo instante, em milissegundos (cronômetros e prazos calculados no servidor).
  return { user, profile, now, nowMs: at.getTime(), today: now.date, tz: profile.timezone, age, ageGroup, sleep: sleepRange(ageGroup) };
});

export type AppContext = Awaited<ReturnType<typeof getContext>>;

/** O mesmo contexto, para as ações: cada chamada conta no teto diário de alterações da conta. */
export async function getActionContext(): Promise<AppContext> {
  const ctx = await getContext();
  await countAction(ctx.user.id);
  return ctx;
}
