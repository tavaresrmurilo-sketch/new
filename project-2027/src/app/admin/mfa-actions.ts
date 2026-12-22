"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { done, fail, type ActionResult } from "@/lib/actions";
import { logAdminAction } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";
import { confirmMfaSetup, replaceRecoveryCodes, resetMfa, verifyMfa } from "@/lib/admin/mfa";

/** Só caminhos do próprio painel (nunca um endereço externo nem a tela de verificação de novo). */
function safeAdminNext(raw: unknown): string {
  const next = String(raw ?? "");
  return /^\/admin(\/[\w-]+)*$/.test(next) && !next.startsWith("/admin/verificar") ? next : "/admin";
}

/** O aparelho guarda por 30 s que o painel levava à verificação: sem isto, ela apareceria de novo. */
function refreshPanel() {
  revalidatePath("/admin", "layout");
}

/** Primeiro código do aplicativo: ativa a verificação e mostra os códigos de recuperação (uma vez). */
export async function confirmMfaSetupAction(formData: FormData): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  const admin = await requireAdmin({ mfa: "pendente" });
  const result = await confirmMfaSetup(admin.id, admin.sessionId, formData.get("code"));
  if (!result.ok) return fail(result.error);
  await logAdminAction(admin, "ativou_2fa", admin.id);
  return done("Verificação em duas etapas ativada.", { recoveryCodes: result.recoveryCodes });
}

/** Código do aplicativo (ou de recuperação) para liberar esta sessão no painel. */
export async function verifyMfaAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin({ mfa: "pendente" });
  const result = await verifyMfa(admin.id, admin.sessionId, formData.get("code"));
  if (!result.ok) return fail(result.error);
  if (result.usedRecovery) await logAdminAction(admin, "usou_codigo_de_recuperacao_2fa", admin.id);
  refreshPanel();
  redirect(safeAdminNext(formData.get("next")));
}

/** Novos códigos de recuperação (os anteriores deixam de valer). Exige a sessão já verificada. */
export async function regenerateRecoveryCodesAction(): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  const admin = await requireAdmin();
  const recoveryCodes = await replaceRecoveryCodes(admin.id);
  await logAdminAction(admin, "gerou_novos_codigos_2fa", admin.id);
  refreshPanel();
  return done("Novos códigos gerados. Os anteriores deixaram de valer.", { recoveryCodes });
}

/** Trocar de aparelho: confirma com um código atual e começa uma configuração nova. */
export async function resetMfaAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const check = await verifyMfa(admin.id, admin.sessionId, formData.get("code"));
  if (!check.ok) return fail(check.error);
  await resetMfa(admin.id);
  await logAdminAction(admin, "reconfigurou_2fa", admin.id);
  refreshPanel();
  redirect("/admin/seguranca");
}
