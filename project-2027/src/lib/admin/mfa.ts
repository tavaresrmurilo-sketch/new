import "server-only";
import { and, count, eq, gt, isNull, lt, or } from "drizzle-orm";
import { isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { matchTotp, newRecoveryCode, newTotpSecret, normalizeRecoveryCode, normalizeTotp, RECOVERY_CODE_COUNT } from "@/lib/auth/totp";
import { decrypt, encrypt, hashToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { mfaFactors, mfaRecoveryCodes, sessions } from "@/lib/db/schema";

/** Por quanto tempo uma sessão verificada vale para o painel administrativo. */
export const MFA_SESSION_HOURS = 12;
/** Códigos errados por conta antes de bloquear por 15 minutos. */
export const MFA_MAX_FAILURES = 5;
const MFA_WINDOW_MINUTES = 15;
/** Teto por dia: sem ele, quem controlasse o e-mail do administrador poderia tentar códigos por meses. */
export const MFA_MAX_FAILURES_PER_DAY = 20;

export type MfaGate = "ok" | "configurar" | "verificar";

const recoveryHash = (userId: string, code: string) => hashToken(`mfa-recovery:${userId}:${code}`);
const failureKey = (userId: string) => `mfa:${userId}`;

export async function mfaFactor(userId: string) {
  const [row] = await db.select().from(mfaFactors).where(eq(mfaFactors.userId, userId)).limit(1);
  return row ?? null;
}

/** Segredo do aplicativo, ou null se não der mais para ler (ex.: APP_SECRET trocado num incidente). */
function readSecret(secretEnc: string): string | null {
  try {
    return decrypt(secretEnc);
  } catch {
    return null;
  }
}

/**
 * Situação da verificação em duas etapas para esta sessão de administrador. Com o APP_SECRET
 * trocado, nem o aplicativo nem os códigos de recuperação antigos valem mais: volta para a
 * configuração, em vez de trancar o administrador para sempre (a troca já encerra todas as sessões).
 */
export async function adminMfaGate(userId: string, sessionId: string, now = new Date()): Promise<MfaGate> {
  const factor = await mfaFactor(userId);
  if (!factor?.confirmedAt || readSecret(factor.secretEnc) === null) return "configurar";
  const [row] = await db.select({ at: sessions.mfaVerifiedAt }).from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId))).limit(1);
  const fresh = row?.at && now.getTime() - row.at.getTime() < MFA_SESSION_HOURS * 3_600_000;
  return fresh ? "ok" : "verificar";
}

export async function recoveryCodesLeft(userId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(mfaRecoveryCodes).where(and(eq(mfaRecoveryCodes.userId, userId), isNull(mfaRecoveryCodes.usedAt)));
  return row?.n ?? 0;
}

/**
 * Segredo da configuração em curso (o mesmo enquanto ela não for confirmada, para o QR code não
 * mudar a cada visita). Devolve null se a verificação já está ativa.
 */
export async function pendingSecret(userId: string): Promise<string | null> {
  const factor = await mfaFactor(userId);
  const current = factor ? readSecret(factor.secretEnc) : null;
  if (factor?.confirmedAt && current) return null;
  if (current) return current;
  // Sem configuração em curso, ou com o segredo ilegível: começa uma nova.
  const secret = newTotpSecret();
  await db
    .insert(mfaFactors)
    .values({ userId, secretEnc: encrypt(secret) })
    .onConflictDoUpdate({ target: mfaFactors.userId, set: { secretEnc: encrypt(secret), confirmedAt: null, lastStep: null, createdAt: new Date() } });
  return secret;
}

async function markSessionVerified(userId: string, sessionId: string, now: Date) {
  await db.update(sessions).set({ mfaVerifiedAt: now }).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));
}

/** Troca os códigos de recuperação (os antigos deixam de valer) e devolve os novos, uma única vez. */
export async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
  await db.transaction(async (tx) => {
    await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
    await tx.insert(mfaRecoveryCodes).values(codes.map((code) => ({ userId, codeHash: recoveryHash(userId, code.replace("-", "")) })));
  });
  return codes;
}

type MfaResult<T> = ({ ok: true } & T) | { ok: false; error: string };

async function blocked(userId: string): Promise<boolean> {
  const key = failureKey(userId);
  return (await isRateLimited(key, MFA_MAX_FAILURES, MFA_WINDOW_MINUTES)) || (await isRateLimited(key, MFA_MAX_FAILURES_PER_DAY, 24 * 60));
}

const BLOCKED = "Muitos códigos errados. Aguarde 15 minutos e tente de novo (depois de 20 erros no dia, até 24 horas).";

/** Confirma a configuração com o primeiro código do aplicativo e gera os códigos de recuperação. */
export async function confirmMfaSetup(userId: string, sessionId: string, raw: unknown, now = new Date()): Promise<MfaResult<{ recoveryCodes: string[] }>> {
  if (await blocked(userId)) return { ok: false, error: BLOCKED };
  const factor = await mfaFactor(userId);
  if (!factor || factor.confirmedAt) return { ok: false, error: "Abra a tela de configuração de novo para ver o QR code." };
  const secret = readSecret(factor.secretEnc);
  if (!secret) return { ok: false, error: "Abra a tela de configuração de novo para ver o QR code." };
  const step = normalizeTotp(raw) ? matchTotp(secret, raw, now.getTime(), null) : null;
  if (step === null) {
    await recordAttempt(failureKey(userId), false);
    return { ok: false, error: "Código incorreto. Confira o horário do celular e digite o código que aparece agora no aplicativo." };
  }
  const [confirmed] = await db
    .update(mfaFactors)
    .set({ confirmedAt: now, lastStep: step })
    .where(and(eq(mfaFactors.userId, userId), isNull(mfaFactors.confirmedAt)))
    .returning({ userId: mfaFactors.userId });
  if (!confirmed) return { ok: false, error: "A verificação em duas etapas já estava ativa." };
  const recoveryCodes = await replaceRecoveryCodes(userId);
  await markSessionVerified(userId, sessionId, now);
  return { ok: true, recoveryCodes };
}

/**
 * Verifica o código do aplicativo (ou um código de recuperação) e libera esta sessão por
 * MFA_SESSION_HOURS. O código do aplicativo é gravado como usado de forma atômica (sem reuso,
 * mesmo com dois pedidos ao mesmo tempo); o de recuperação vale uma única vez.
 */
export async function verifyMfa(userId: string, sessionId: string, raw: unknown, now = new Date()): Promise<MfaResult<{ usedRecovery: boolean }>> {
  if (await blocked(userId)) return { ok: false, error: BLOCKED };
  const factor = await mfaFactor(userId);
  if (!factor?.confirmedAt) return { ok: false, error: "A verificação em duas etapas ainda não foi configurada." };

  if (normalizeTotp(raw)) {
    const secret = readSecret(factor.secretEnc);
    const step = secret ? matchTotp(secret, raw, now.getTime(), factor.lastStep ?? null) : null;
    if (step !== null) {
      const [used] = await db
        .update(mfaFactors)
        .set({ lastStep: step })
        .where(and(eq(mfaFactors.userId, userId), or(isNull(mfaFactors.lastStep), lt(mfaFactors.lastStep, step))))
        .returning({ userId: mfaFactors.userId });
      if (used) {
        await recordAttempt(failureKey(userId), true);
        await markSessionVerified(userId, sessionId, now);
        return { ok: true, usedRecovery: false };
      }
    }
  } else {
    const code = normalizeRecoveryCode(raw);
    if (code) {
      const [used] = await db
        .update(mfaRecoveryCodes)
        .set({ usedAt: now })
        .where(and(eq(mfaRecoveryCodes.userId, userId), eq(mfaRecoveryCodes.codeHash, recoveryHash(userId, code)), isNull(mfaRecoveryCodes.usedAt)))
        .returning({ id: mfaRecoveryCodes.id });
      if (used) {
        await recordAttempt(failureKey(userId), true);
        await markSessionVerified(userId, sessionId, now);
        return { ok: true, usedRecovery: true };
      }
    }
  }
  await recordAttempt(failureKey(userId), false);
  return { ok: false, error: "Código incorreto ou já usado." };
}

/** Desativa a verificação (para configurar outro aparelho) e tira a liberação das sessões. */
export async function resetMfa(userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
    await tx.delete(mfaFactors).where(eq(mfaFactors.userId, userId));
    await tx.update(sessions).set({ mfaVerifiedAt: null }).where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date(0))));
  });
}
