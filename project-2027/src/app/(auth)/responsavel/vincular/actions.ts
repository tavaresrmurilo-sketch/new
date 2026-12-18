"use server";

import { redirect } from "next/navigation";
import { done, fail, type ActionResult } from "@/lib/actions";
import { clientIp, isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { createSession, getSession } from "@/lib/auth/session";
import { acceptFamilyInvite, createGuardianAccount } from "@/lib/family/service";

/** Cria a conta de responsável a partir do convite e entra no painel da família. */
export async function createGuardianAccountAction(formData: FormData): Promise<ActionResult> {
  const ip = await clientIp();
  const key = `familia-conta:${ip}`;
  if (await isRateLimited(key, 10, 60)) return fail("Muitas tentativas. Aguarde alguns minutos.");
  await recordAttempt(key, false);
  const created = await createGuardianAccount({
    token: formData.get("token"),
    name: String(formData.get("name") ?? ""),
    password: String(formData.get("password") ?? ""),
    birthDate: String(formData.get("birthDate") ?? ""),
    acceptTerms: formData.get("acceptTerms") === "on",
  });
  if (!created.ok) return fail(created.error);
  await createSession(created.data.userId, "senha");
  redirect("/familia");
}

/** Vincula a conta já existente (com o mesmo e-mail do convite) ao adolescente. */
export async function acceptFamilyInviteAction(formData: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return fail("Entre na sua conta para vincular.");
  const accepted = await acceptFamilyInvite(formData.get("token"), session.user.id);
  if (!accepted.ok) return fail(accepted.error);
  redirect("/familia");
  return done();
}
