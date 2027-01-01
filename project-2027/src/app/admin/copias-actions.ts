"use server";

import { fail } from "@/lib/actions";
import { logSecurityEvent } from "@/lib/admin/audit";
import { adminOrConfirm, requireAdmin, type AdminSession } from "@/lib/admin/auth";
import { checkKeyCopy, createKeyCopy, findDatabaseCopy, type KeyCheck } from "@/lib/admin/backups";
import type { CopyRefusal } from "@/lib/admin/copy-steps";
import { checkServerToken, serverTokenMatches } from "@/lib/admin/mfa";
import { takeSlot } from "@/lib/auth/rate-limit";
import { noticeTime, requestDevice } from "@/lib/auth/account-email";
import { copyFileKind, KEY_FILE_MAX_BYTES } from "@/lib/backup/file-kind";
import { passphraseProblem } from "@/lib/backup/keys-file";
import { APP_NAME, FILE_PREFIX, FORMER_FILE_PREFIX } from "@/lib/brand";
import { logError } from "@/lib/errors";

/** `identidade`: falta confirmar quem é (a tela pede ali mesmo e repete o pedido, sem perder o que foi digitado). */
export type CopyResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string; reason?: "identidade" };

const VOLTAR = "/admin/copias";
const KEY_FILE_NAME = `o nome começa com ${FILE_PREFIX}-chaves (ou ${FORMER_FILE_PREFIX}-chaves, nas cópias antigas) e termina em .html.`;
const NOT_A_KEY_FILE = `Este arquivo não é uma cópia das chaves do ${APP_NAME}: ${KEY_FILE_NAME}`;
const CONFIRM: CopyResult<never> = { ok: false, reason: "identidade", error: "Confirme que é você para continuar." };

/** A recusa fica na auditoria com o motivo (nunca com o que foi digitado): é o que a tela mostra depois. */
async function refuse(admin: AdminSession, event: "recusou_copia_das_chaves" | "recusou_conferencia_das_chaves" | "recusou_conferencia_do_banco", motivo: CopyRefusal, error: string): Promise<CopyResult<never>> {
  await logSecurityEvent(admin, event, { motivo, navegador: await requestDevice() });
  return { ok: false, error };
}

/**
 * Cria a cópia cifrada das chaves do servidor. Três provas: administrador, verificação feita há
 * poucos minutos e o ADMIN_SETUP_TOKEN (que só quem controla o servidor conhece). Os valores nunca
 * saem do servidor em claro; os administradores recebem um aviso por e-mail.
 */
export async function createKeyCopyAction(formData: FormData): Promise<CopyResult<{ html: string; fileName: string }>> {
  const admin = await adminOrConfirm(VOLTAR);
  if (!admin) return CONFIRM;
  const passphrase = String(formData.get("passphrase") ?? "");
  const problem = passphraseProblem(passphrase);
  if (problem) return fail(problem);
  const token = await checkServerToken(admin.id, formData.get("token"));
  if (!token.ok) {
    if (token.blocked) return fail(token.error);
    return refuse(admin, "recusou_copia_das_chaves", "token", "Token do servidor incorreto. Copie de novo o ADMIN_SETUP_TOKEN que você guardou, inteiro, e veja se ele não foi trocado pela senha do arquivo.");
  }
  // Só depois de o token ser aceito: antes, esta resposta ajudaria a adivinhá-lo.
  if (serverTokenMatches(passphrase)) return fail("Você colou o token do servidor no campo da senha. Gere uma senha nova ou cole a que você guardou para o arquivo.");
  try {
    const copy = await createKeyCopy(passphrase);
    await logSecurityEvent(admin, "criou_copia_das_chaves", { chaves: copy.names, impressao: copy.fingerprint, criadaEm: copy.createdAt, navegador: await requestDevice() });
    return { ok: true, data: { html: copy.html, fileName: copy.fileName } };
  } catch (error) {
    await logError("copia-das-chaves", error);
    return fail("O servidor não conseguiu criar o arquivo agora. Nada foi alterado: tente de novo em alguns minutos.");
  }
}

/** Abre a cópia guardada e diz se cada chave é igual à do servidor, sem mostrar os valores. */
export async function checkKeyCopyAction(formData: FormData): Promise<CopyResult<{ items: KeyCheck[]; complete: boolean; madeHere: boolean; createdAt: string }>> {
  const admin = await adminOrConfirm(VOLTAR);
  if (!admin) return CONFIRM;
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Escolha o arquivo das chaves que você guardou.");
  if (!(await takeSlot(`conferir-chaves:${admin.id}`, 20, 60))) return fail("Foram 20 conferências na última hora. Espere um pouco e tente de novo.");
  const event = "recusou_conferencia_das_chaves";
  if ((await copyFileKind(file)).kind === "banco") {
    return refuse(admin, event, "arquivo_trocado", `Este é o arquivo do banco. Aqui vai o das chaves: ${KEY_FILE_NAME}`);
  }
  if (file.size > KEY_FILE_MAX_BYTES) return refuse(admin, event, "arquivo", NOT_A_KEY_FILE);
  const passphrase = String(formData.get("passphrase") ?? "");
  const result = await checkKeyCopy(await file.text(), passphrase);
  if (!result.ok) {
    if (result.reason === "arquivo") return refuse(admin, event, "arquivo", NOT_A_KEY_FILE);
    if (serverTokenMatches(passphrase)) return refuse(admin, event, "token_como_senha", "Você colou o token do servidor. Aqui vai a senha do arquivo: a que você guardou antes de criá-lo.");
    const made = noticeTime(new Date(result.createdAt!));
    const origin = result.madeHere ? "Cada arquivo tem a própria senha: use a que você guardou para ele." : "Além disso, ele não foi criado neste painel: pode ser um arquivo da prévia.";
    return refuse(admin, event, "senha", `A senha não abriu o arquivo criado em ${made}. ${origin} Se não encontrar a senha certa, crie outro arquivo na etapa 1: este deixa de ser necessário.`);
  }
  const { items, complete, madeHere, createdAt } = result;
  if (complete) await logSecurityEvent(admin, "conferiu_copia_das_chaves", { impressao: result.fingerprint, copia: noticeTime(new Date(createdAt)), navegador: await requestDevice() });
  else await refuse(admin, event, "chaves_diferentes", "");
  return { ok: true, data: { items, complete, madeHere, createdAt } };
}

/** O arquivo que acabou de chegar ao aparelho é igual ao que o servidor criou? */
export async function databaseCopyArrivedAction(sha256: string): Promise<CopyResult> {
  await requireAdmin({ voltar: VOLTAR });
  return (await findDatabaseCopy(String(sha256))) ? { ok: true, data: undefined } : fail("O arquivo não chegou inteiro. Crie a cópia de novo.");
}

/** O arquivo guardado (pelo resumo calculado no aparelho) é uma cópia íntegra criada neste painel? */
export async function checkDatabaseCopyAction(sha256: string): Promise<CopyResult<{ createdAt: string; rows: number }>> {
  const admin = await requireAdmin({ voltar: VOLTAR });
  const copy = await findDatabaseCopy(String(sha256));
  if (!copy) {
    return refuse(admin, "recusou_conferencia_do_banco", "arquivo", "Este arquivo não é igual a nenhuma cópia criada neste painel. Ele pode estar incompleto, alterado ou ser da prévia: crie outra na etapa 1.");
  }
  await logSecurityEvent(admin, "conferiu_copia_do_banco", { copia: noticeTime(copy.at), sha256: String(sha256), navegador: await requestDevice() });
  return { ok: true, data: { createdAt: copy.at.toISOString(), rows: Number(copy.details.registros ?? 0) } };
}
