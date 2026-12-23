"use server";

import { done, fail, type ActionResult } from "@/lib/actions";
import { logSecurityEvent } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";
import { checkKeyCopy, createKeyCopy, findDatabaseCopy, type KeyCheck } from "@/lib/admin/backups";
import { checkServerToken, serverTokenMatches } from "@/lib/admin/mfa";
import { takeSlot } from "@/lib/auth/rate-limit";
import { noticeTime, requestDevice } from "@/lib/auth/account-email";
import { passphraseProblem } from "@/lib/backup/keys-file";

const BACK = "/admin/copias";

/**
 * Cria a cópia cifrada das chaves do servidor. Três provas: administrador, verificação feita há
 * poucos minutos e o ADMIN_SETUP_TOKEN (que só quem controla o servidor conhece). Os valores nunca
 * saem do servidor em claro; os administradores recebem um aviso por e-mail.
 */
export async function createKeyCopyAction(formData: FormData): Promise<ActionResult<{ html: string; fileName: string }>> {
  const admin = await requireAdmin({ recente: true, voltar: BACK });
  const passphrase = String(formData.get("passphrase") ?? "");
  const problem = passphraseProblem(passphrase);
  if (problem) return fail(problem);
  if (passphrase.trim() !== String(formData.get("confirm") ?? "").trim()) return fail("As duas senhas não são iguais.");
  if (serverTokenMatches(passphrase)) return fail("Use uma senha diferente do token do servidor.");
  const navegador = await requestDevice();
  const token = await checkServerToken(admin.id, formData.get("token"));
  if (!token.ok) {
    if (!token.blocked) await logSecurityEvent(admin, "recusou_copia_das_chaves", { navegador });
    return fail(token.error);
  }
  const copy = await createKeyCopy(passphrase);
  await logSecurityEvent(admin, "criou_copia_das_chaves", { chaves: copy.names, impressao: copy.fingerprint, navegador });
  return done("Cópia criada. Baixe o arquivo e guarde a senha em outro lugar.", { html: copy.html, fileName: copy.fileName });
}

/** Abre a cópia guardada e diz se cada chave é igual à do servidor, sem mostrar os valores. */
export async function checkKeyCopyAction(formData: FormData): Promise<ActionResult<{ items: KeyCheck[]; complete: boolean }>> {
  const admin = await requireAdmin({ recente: true, voltar: BACK });
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Escolha o arquivo da cópia das chaves.");
  if (file.size > 200_000) return fail("Este arquivo não é uma cópia das chaves do PROJECT 2027.");
  if (!(await takeSlot(`conferir-chaves:${admin.id}`, 20, 60))) return fail("Muitas conferências na última hora. Aguarde e tente de novo.");
  const result = await checkKeyCopy(await file.text(), String(formData.get("passphrase") ?? ""));
  if (!result.ok) return fail(result.error);
  if (result.complete) await logSecurityEvent(admin, "conferiu_copia_das_chaves", { impressao: result.fingerprint, copia: noticeTime(new Date(result.createdAt)), navegador: await requestDevice() });
  return done(result.complete ? "Tudo certo: a cópia tem todas as chaves em uso." : undefined, { items: result.items, complete: result.complete });
}

/** O arquivo guardado (pelo resumo calculado no aparelho) é uma cópia íntegra criada neste painel? */
export async function checkDatabaseCopyAction(sha256: string): Promise<ActionResult> {
  const admin = await requireAdmin({ voltar: BACK });
  const copy = await findDatabaseCopy(String(sha256));
  if (!copy) return fail("Este arquivo não corresponde a nenhuma cópia criada no painel. Ele pode estar incompleto ou alterado: crie outra cópia.");
  await logSecurityEvent(admin, "conferiu_copia_do_banco", { copia: noticeTime(copy.at), sha256: String(sha256) });
  return done(`Arquivo íntegro: cópia de ${noticeTime(copy.at)}, com ${Number(copy.details.registros ?? 0).toLocaleString("pt-BR")} registros.`);
}
