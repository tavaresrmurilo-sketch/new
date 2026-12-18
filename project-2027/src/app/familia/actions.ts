"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { done, fail, type ActionResult } from "@/lib/actions";
import { destroyAllSessions, requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { parseDailyLimit } from "@/lib/family/rules";
import { isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import {
  cancelTeenDeletion,
  disconnectTeenGoogle,
  endGuardianLink,
  inviteCoGuardian,
  linkedTeens,
  requestTeenDeletion,
  revokeTeenShareLinks,
  updateTeenControls,
} from "@/lib/family/service";

/**
 * Ações do painel da família. Cada uma confere, no serviço, se o vínculo é deste responsável
 * (isolamento entre famílias) antes de ler ou mudar qualquer coisa.
 */

function refresh(linkId?: string) {
  revalidatePath("/familia");
  if (linkId) revalidatePath(`/familia/${linkId}`);
}

export async function saveTeenControlsAction(linkId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const limit = parseDailyLimit(formData.get("dailyLimitMin"));
  if (limit === "invalido") return fail("O aviso de tempo precisa ficar entre 15 min e 10 h, em passos de 5 min (ou vazio).");
  const result = await updateTeenControls(user.id, linkId, {
    allowProfessionals: formData.get("allowProfessionals") === "on",
    allowGoogleCalendar: formData.get("allowGoogleCalendar") === "on",
    allowPurchases: formData.get("allowPurchases") === "on",
    dailyLimitMin: limit,
  });
  if (!result.ok) return fail(result.error);
  refresh(linkId);
  return done(result.data.changes.length ? "Permissões salvas. O adolescente foi avisado do que mudou." : "Nada mudou.");
}

export async function revokeShareLinkAction(linkId: string, shareLinkId: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await revokeTeenShareLinks(user.id, linkId, shareLinkId);
  if (!result.ok) return fail(result.error);
  refresh(linkId);
  return done("Acesso do profissional revogado.");
}

export async function revokeAllShareLinksAction(linkId: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await revokeTeenShareLinks(user.id, linkId, "todos");
  if (!result.ok) return fail(result.error);
  refresh(linkId);
  return done(result.data.revoked ? "Todos os acessos de profissionais foram revogados." : "Não havia acessos ativos.");
}

export async function disconnectGoogleAction(linkId: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await disconnectTeenGoogle(user.id, linkId);
  if (!result.ok) return fail(result.error);
  refresh(linkId);
  return done("Google Agenda desconectado.");
}

export async function inviteCoGuardianAction(linkId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const key = `familia-co:${user.id}`;
  if (await isRateLimited(key, 5, 60)) return fail("Muitos convites seguidos. Aguarde uma hora.");
  await recordAttempt(key, false);
  const result = await inviteCoGuardian(user.id, linkId, formData.get("email"));
  if (!result.ok) return fail(result.error);
  refresh(linkId);
  return done(`Convite enviado para ${result.data.to}. O link vale por 7 dias.`);
}

export async function requestDeletionAction(linkId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const result = await requestTeenDeletion(user.id, linkId, String(formData.get("confirm") ?? ""));
  if (!result.ok) return fail(result.error);
  refresh(linkId);
  return done("Exclusão agendada para daqui a 7 dias. Você pode cancelar até lá.");
}

export async function cancelDeletionAction(linkId: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await cancelTeenDeletion(user.id, linkId);
  if (!result.ok) return fail(result.error);
  refresh(linkId);
  return done("Exclusão cancelada.");
}

export async function endLinkAction(linkId: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await endGuardianLink(user.id, linkId);
  if (!result.ok) return fail(result.error);
  refresh();
  redirect("/familia");
}

/** Conta de responsável que também quer usar o app: segue para a configuração inicial. */
export async function startUsingAppAction(): Promise<ActionResult> {
  const user = await requireUser();
  if (user.kind !== "responsavel") redirect("/hoje");
  await db.update(users).set({ kind: "pessoa" }).where(eq(users.id, user.id));
  redirect("/onboarding");
}

/** Exclui a conta de responsável (os vínculos acabam junto; as contas dos adolescentes continuam). */
export async function deleteGuardianAccountAction(): Promise<ActionResult> {
  const user = await requireUser();
  if (user.kind !== "responsavel") return fail("Para excluir a sua conta completa, use Ajustes › Seus dados.");
  if ((await linkedTeens(user.id)).some((t) => t.deletionScheduledFor)) {
    return fail("Há uma exclusão de conta agendada por você. Cancele ou espere ela acontecer antes de excluir a sua conta.");
  }
  await destroyAllSessions(user.id);
  await db.delete(users).where(eq(users.id, user.id));
  redirect("/entrar?conta=excluida");
}
