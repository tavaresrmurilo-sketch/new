"use server";

import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { done, fail, type ActionResult } from "@/lib/actions";
import { logSecurityEvent } from "@/lib/admin/audit";
import { requireAdmin, type AdminSession } from "@/lib/admin/auth";
import { confirmTotp, replaceRecoveryCodes, unverifyOtherSessions, verifyMfa, verifyServerToken, type MfaMethod } from "@/lib/admin/mfa";
import { passkeyAuthenticationOptions, passkeyRegistrationOptions, registerPasskey, renamePasskey, revokePasskey, verifyPasskey } from "@/lib/admin/passkeys";
import { safeAdminPath } from "@/lib/admin/paths";
import { requestDevice } from "@/lib/auth/account-email";
import { renewSessionToken } from "@/lib/auth/session";
import { isUuid } from "@/lib/validation";

/** O aparelho guarda por 30 s que o painel levava à verificação: sem isto, ela apareceria de novo. */
function refreshPanel() {
  revalidatePath("/admin", "layout");
}

/** Sessão verificada: ganha um cookie novo (uma cópia do anterior não entra junto) e fica na auditoria. */
async function onVerified(admin: AdminSession, metodo: MfaMethod, extra: Record<string, unknown> = {}) {
  await renewSessionToken(admin.sessionId);
  const navegador = await requestDevice();
  if (metodo === "codigo_de_recuperacao") return logSecurityEvent(admin, "usou_codigo_de_recuperacao_2fa", { navegador });
  if (metodo === "token_do_servidor") return logSecurityEvent(admin, "usou_token_do_servidor", { navegador });
  return logSecurityEvent(admin, "verificou_identidade", { metodo, navegador, ...extra });
}

async function logRefused(admin: AdminSession, metodo: "passkey" | "codigo" | "token_do_servidor", motivo?: string) {
  await logSecurityEvent(admin, "falhou_verificacao", { metodo, ...(motivo ? { motivo } : {}), navegador: await requestDevice() });
}

/** Primeira forma de verificação da conta: entrega códigos de recuperação novos (os antigos deixam de valer). */
async function codesForFirstFactor(admin: AdminSession): Promise<string[]> {
  return admin.security.gate === "configurar" ? replaceRecoveryCodes(admin.id) : [];
}

/* ------------------------------- Verificação ------------------------------ */

/** Desafio para o botão "Verificar identidade" (um por sessão, uso único, 5 minutos). */
export async function passkeyLoginOptionsAction(): Promise<ActionResult<{ options: PublicKeyCredentialRequestOptionsJSON }>> {
  const admin = await requireAdmin({ mfa: "pendente" });
  const result = await passkeyAuthenticationOptions(admin.id, admin.sessionId);
  return result.ok ? done(undefined, { options: result.options }) : fail(result.error);
}

/** Resposta assinada pelo aparelho: confere tudo no servidor e libera esta sessão. */
export async function passkeyLoginAction(response: unknown): Promise<ActionResult> {
  const admin = await requireAdmin({ mfa: "pendente" });
  const result = await verifyPasskey(admin.id, admin.sessionId, response);
  if (!result.ok) {
    if (result.reason !== "bloqueado") await logRefused(admin, "passkey", result.reason);
    return fail(result.error);
  }
  await onVerified(admin, "passkey", { aparelho: result.label });
  refreshPanel();
  return done();
}

/** Confere o código do aplicativo, de recuperação ou de ativação e libera esta sessão. null = aceito. */
async function acceptCode(admin: AdminSession, formData: FormData): Promise<ActionResult | null> {
  const result = await verifyMfa(admin.id, admin.sessionId, formData.get("code"));
  if (!result.ok) {
    if (!result.blocked) await logRefused(admin, "codigo");
    return fail(result.error);
  }
  await onVerified(admin, result.method);
  refreshPanel();
  return null;
}

/** Código do aplicativo, de recuperação ou de ativação para liberar esta sessão no painel. */
export async function verifyMfaAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin({ mfa: "pendente" });
  const refused = await acceptCode(admin, formData);
  if (refused) return refused;
  redirect(safeAdminPath(formData.get("next")));
}

/** A mesma verificação, sem sair da tela: o que a pessoa já digitou nela continua lá. */
export async function confirmWithCodeAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin({ mfa: "pendente" });
  return (await acceptCode(admin, formData)) ?? done();
}

/** Último recurso: prova de controle do servidor com o ADMIN_SETUP_TOKEN. */
export async function verifyServerTokenAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin({ mfa: "pendente" });
  const result = await verifyServerToken(admin.id, admin.sessionId, formData.get("token"));
  if (!result.ok) {
    if (!result.blocked) await logRefused(admin, "token_do_servidor");
    return fail(result.error);
  }
  await onVerified(admin, result.method);
  refreshPanel();
  redirect(safeAdminPath(formData.get("next")));
}

/* --------------------------------- Passkeys -------------------------------- */

/** Desafio para cadastrar um aparelho. Exige verificação recente: o login por e-mail nunca basta. */
export async function passkeyRegisterOptionsAction(): Promise<ActionResult<{ options: PublicKeyCredentialCreationOptionsJSON }>> {
  const admin = await requireAdmin({ mfa: "verificada", recente: true, voltar: "/admin/dispositivos" });
  const result = await passkeyRegistrationOptions(admin, admin.sessionId);
  return result.ok ? done(undefined, { options: result.options }) : fail(result.error);
}

export async function passkeyRegisterAction(response: unknown, label: string): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  const admin = await requireAdmin({ mfa: "verificada", recente: true, voltar: "/admin/dispositivos" });
  const result = await registerPasskey(admin.id, admin.sessionId, response, label);
  if (!result.ok) {
    if (result.reason !== "bloqueado") await logSecurityEvent(admin, "falhou_verificacao", { metodo: "cadastro_de_passkey", motivo: result.reason, navegador: await requestDevice() });
    return fail(result.error);
  }
  await logSecurityEvent(admin, "cadastrou_passkey", { aparelho: result.label, sincronizada: result.synced, navegador: await requestDevice() });
  // Sem revalidar aqui: a tela seria refeita e os códigos de recuperação sumiriam antes de serem lidos.
  return done("Aparelho autorizado.", { recoveryCodes: await codesForFirstFactor(admin) });
}

export async function renamePasskeyAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const renamed = isUuid(id) ? await renamePasskey(admin.id, id, formData.get("label")) : null;
  if (!renamed) return fail("Aparelho não encontrado.");
  if (renamed.from !== renamed.to) await logSecurityEvent(admin, "renomeou_passkey", { de: renamed.from, para: renamed.to });
  refreshPanel();
  return done("Nome atualizado.");
}

/** Revoga um aparelho: a passkey deixa de valer na hora e as outras sessões precisam se verificar de novo. */
export async function revokePasskeyAction(id: string): Promise<ActionResult<{ credentialId: string }>> {
  const admin = await requireAdmin({ recente: true, voltar: "/admin/dispositivos" });
  const revoked = isUuid(id) ? await revokePasskey(admin.id, admin.sessionId, id) : null;
  if (!revoked) return fail("Aparelho não encontrado.");
  await logSecurityEvent(admin, "revogou_passkey", { aparelho: revoked.label, navegador: await requestDevice() });
  refreshPanel();
  return done("Aparelho revogado. Apague também a passkey nas senhas do aparelho.", { credentialId: revoked.credentialId });
}

/* ------------------------ Autenticador e recuperação ----------------------- */

/** Primeiro código do aplicativo: só agora a chave nova passa a valer (e a anterior deixa de valer). */
export async function confirmMfaSetupAction(formData: FormData): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  const admin = await requireAdmin({ mfa: "verificada", recente: true, voltar: "/admin/seguranca/autenticador" });
  const result = await confirmTotp(admin.id, formData.get("code"));
  if (!result.ok) return fail(result.error);
  if (result.renewed) await unverifyOtherSessions(admin.id, admin.sessionId);
  await logSecurityEvent(admin, result.renewed ? "renovou_autenticador" : "ativou_2fa", { navegador: await requestDevice() });
  return done(result.renewed ? "Chave renovada. A anterior não vale mais." : "Aplicativo autenticador ativado.", { recoveryCodes: await codesForFirstFactor(admin) });
}

/** Novos códigos de recuperação (os anteriores deixam de valer). */
export async function regenerateRecoveryCodesAction(): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  const admin = await requireAdmin({ recente: true, voltar: "/admin/seguranca" });
  const recoveryCodes = await replaceRecoveryCodes(admin.id);
  await logSecurityEvent(admin, "gerou_novos_codigos_2fa", { navegador: await requestDevice() });
  refreshPanel();
  return done("Novos códigos gerados. Os anteriores deixaram de valer.", { recoveryCodes });
}
