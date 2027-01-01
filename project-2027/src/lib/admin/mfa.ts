import "server-only";
import { and, count, eq, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { startAttempt } from "@/lib/auth/rate-limit";
import { matchTotp, newRecoveryCode, newTotpSecret, normalizeRecoveryCode, normalizeTotp, RECOVERY_CODE_COUNT } from "@/lib/auth/totp";
import { decrypt, encrypt, hashToken, safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { adminPasskeys, mfaFactors, mfaRecoveryCodes, sessions } from "@/lib/db/schema";
import { relyingParty } from "./webauthn-config";

/**
 * Verificação em duas etapas do painel administrativo. Formas de se verificar, da mais prática à de
 * último recurso: passkey (ver passkeys.ts), aplicativo autenticador, código de recuperação e o
 * token do servidor (ADMIN_SETUP_TOKEN, que só quem controla a Vercel conhece).
 *
 * Regra central: cadastrar uma forma nova de verificação exige já ter passado por uma dessas. O
 * login no app (código por e-mail, Google ou senha) nunca basta, nem na primeira configuração.
 */

/** Por quanto tempo uma sessão verificada vale para o painel administrativo. */
export const MFA_SESSION_HOURS = 12;
/** Mudar aparelhos, chaves e códigos exige verificação feita há poucos minutos (aparelho aberto não basta). */
export const MFA_RECENT_MINUTES = 10;
/** Códigos errados por conta antes de bloquear por 15 minutos. */
export const MFA_MAX_FAILURES = 5;
const MFA_WINDOW_MINUTES = 15;
/** Teto por dia: sem ele, quem controlasse o e-mail do administrador poderia tentar códigos por meses. */
export const MFA_MAX_FAILURES_PER_DAY = 20;
/** Chave nova do autenticador mostrada na tela e ainda não confirmada: depois disso, vira outra. */
export const TOTP_PENDING_MINUTES = 10;
/** Validade do código de ativação entregue a um administrador novo. */
export const ACTIVATION_CODE_DAYS = 7;
/** Tamanho mínimo do ADMIN_SETUP_TOKEN. */
export const SERVER_TOKEN_MIN = 24;

export type MfaGate = "ok" | "configurar" | "verificar";
export type MfaMethod = "passkey" | "autenticador" | "codigo_de_recuperacao" | "token_do_servidor";
export type TotpState = "ativo" | "invalidado" | "nenhum";

const recoveryHash = (userId: string, code: string) => hashToken(`mfa-recovery:${userId}:${code}`);
/** Erros por conta, em 15 minutos e no dia. A tentativa conta antes de o código ser conferido. */
const startMfaAttempt = (userId: string) =>
  startAttempt([
    { key: `mfa:${userId}`, limit: MFA_MAX_FAILURES, minutes: MFA_WINDOW_MINUTES },
    { key: `mfa:${userId}`, limit: MFA_MAX_FAILURES_PER_DAY, minutes: 24 * 60 },
  ]);

export async function mfaFactor(userId: string) {
  const [row] = await db.select().from(mfaFactors).where(eq(mfaFactors.userId, userId)).limit(1);
  return row ?? null;
}

type Factor = NonNullable<Awaited<ReturnType<typeof mfaFactor>>>;

/** Segredo do aplicativo, ou null se não der mais para ler (ex.: APP_SECRET trocado num incidente). */
function readSecret(secretEnc: string | null): string | null {
  if (!secretEnc) return null;
  try {
    return decrypt(secretEnc);
  } catch {
    return null;
  }
}

function totpStateOf(factor: Pick<Factor, "secretEnc" | "confirmedAt" | "revokedAt"> | null): TotpState {
  if (!factor?.confirmedAt) return "nenhum";
  return factor.revokedAt || readSecret(factor.secretEnc) === null ? "invalidado" : "ativo";
}

const usableCode = (userId: string, now: Date) =>
  and(eq(mfaRecoveryCodes.userId, userId), isNull(mfaRecoveryCodes.usedAt), or(isNull(mfaRecoveryCodes.expiresAt), gt(mfaRecoveryCodes.expiresAt, now)));

export type AdminSecurity = {
  gate: MfaGate;
  /** Verificada há no máximo MFA_RECENT_MINUTES: pode mudar aparelhos, chaves e códigos. */
  recent: boolean;
  /** Quando essa confirmação recente vence (null = já venceu). */
  recentUntil: Date | null;
  verified: boolean;
  totp: TotpState;
  totpSince: Date | null;
  passkeys: number;
};

/**
 * Situação da verificação nesta sessão de administrador:
 * - "verificar": ainda não provou a identidade (ou a prova venceu);
 * - "configurar": provou (código de recuperação, de ativação ou token do servidor), mas não tem
 *   nenhuma forma ativa: precisa cadastrar uma antes de usar o painel;
 * - "ok": painel liberado.
 */
export async function adminSecurity(userId: string, sessionId: string, now = new Date()): Promise<AdminSecurity> {
  const { id: rpId } = await relyingParty();
  const [row] = await db
    .select({
      at: sessions.mfaVerifiedAt,
      secretEnc: mfaFactors.secretEnc,
      confirmedAt: mfaFactors.confirmedAt,
      revokedAt: mfaFactors.revokedAt,
      passkeys: sql<number>`(select count(*)::int from ${adminPasskeys} where ${adminPasskeys.userId} = ${sessions.userId} and ${adminPasskeys.revokedAt} is null and ${adminPasskeys.rpId} = ${rpId})`,
    })
    .from(sessions)
    .leftJoin(mfaFactors, eq(mfaFactors.userId, sessions.userId))
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
    .limit(1);
  const age = row?.at ? now.getTime() - row.at.getTime() : Infinity;
  const verified = age < MFA_SESSION_HOURS * 3_600_000;
  const totp = totpStateOf(row?.secretEnc ? { secretEnc: row.secretEnc, confirmedAt: row.confirmedAt, revokedAt: row.revokedAt } : null);
  const passkeys = row?.passkeys ?? 0;
  return {
    gate: !verified ? "verificar" : totp === "ativo" || passkeys > 0 ? "ok" : "configurar",
    recent: age < MFA_RECENT_MINUTES * 60_000,
    recentUntil: row?.at && age < MFA_RECENT_MINUTES * 60_000 ? new Date(row.at.getTime() + MFA_RECENT_MINUTES * 60_000) : null,
    verified,
    totp,
    totpSince: totp === "ativo" ? (row?.confirmedAt ?? null) : null,
    passkeys,
  };
}

export async function adminMfaGate(userId: string, sessionId: string, now = new Date()): Promise<MfaGate> {
  return (await adminSecurity(userId, sessionId, now)).gate;
}

export async function recoveryCodesLeft(userId: string, now = new Date()): Promise<number> {
  const [row] = await db.select({ n: count() }).from(mfaRecoveryCodes).where(usableCode(userId, now));
  return row?.n ?? 0;
}

export async function markSessionVerified(userId: string, sessionId: string, now = new Date()): Promise<void> {
  await db.update(sessions).set({ mfaVerifiedAt: now }).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));
}

/** Tira a liberação do painel das outras sessões da conta (elas continuam no app, mas precisam se verificar de novo). */
export async function unverifyOtherSessions(userId: string, sessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ mfaVerifiedAt: null })
    .where(and(eq(sessions.userId, userId), sql`${sessions.id} <> ${sessionId}`, isNotNull(sessions.mfaVerifiedAt)));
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

/**
 * Código de ativação para um administrador novo: quem o nomeou entrega em mãos (ou por um canal
 * seguro). Sem ele, quem só tivesse acesso ao e-mail da pessoa poderia cadastrar o próprio aparelho.
 */
export async function createActivationCode(userId: string, now = new Date()): Promise<string> {
  const code = newRecoveryCode();
  await db.transaction(async (tx) => {
    await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
    await tx.insert(mfaRecoveryCodes).values({ userId, codeHash: recoveryHash(userId, code.replace("-", "")), expiresAt: new Date(now.getTime() + ACTIVATION_CODE_DAYS * 86_400_000) });
  });
  return code;
}

/** `blocked`: tentativa nem conferida (limite atingido); não gera mais registros na auditoria. */
type MfaResult<T> = ({ ok: true } & T) | { ok: false; error: string; blocked?: true };

const BLOCKED = "Muitos códigos errados. Aguarde 15 minutos e tente de novo (depois de 20 erros no dia, até 24 horas).";

/**
 * Começa a configuração (ou a renovação) do aplicativo autenticador e devolve a chave a mostrar no
 * QR code. A chave atual, se houver, continua valendo até a nova ser confirmada. A nova vence em
 * TOTP_PENDING_MINUTES: uma foto antiga da tela não serve para nada.
 */
export async function startTotpSetup(userId: string, now = new Date()): Promise<string> {
  const factor = await mfaFactor(userId);
  const fresh = factor?.pendingCreatedAt && now.getTime() - factor.pendingCreatedAt.getTime() < TOTP_PENDING_MINUTES * 60_000;
  const current = fresh ? readSecret(factor.pendingSecretEnc) : null;
  if (current) return current;
  const secret = newTotpSecret();
  const pending = { pendingSecretEnc: encrypt(secret), pendingCreatedAt: now };
  // secret_enc é obrigatório: numa conta sem autenticador, fica um marcador que não abre nada.
  await db.insert(mfaFactors).values({ userId, secretEnc: "pendente", ...pending }).onConflictDoUpdate({ target: mfaFactors.userId, set: pending });
  return secret;
}

/** Confirma a chave nova com o primeiro código do aplicativo: só agora ela passa a valer (e a anterior deixa de valer). */
export async function confirmTotp(userId: string, raw: unknown, now = new Date()): Promise<MfaResult<{ renewed: boolean }>> {
  const factor = await mfaFactor(userId);
  const fresh = factor?.pendingCreatedAt && now.getTime() - factor.pendingCreatedAt.getTime() < TOTP_PENDING_MINUTES * 60_000;
  const secret = fresh ? readSecret(factor.pendingSecretEnc) : null;
  if (!factor || !secret) return { ok: false, error: "Esta chave venceu. Recarregue a página para ver um QR code novo." };
  const attempt = await startMfaAttempt(userId);
  if (!attempt) return { ok: false, error: BLOCKED, blocked: true };
  const step = normalizeTotp(raw) ? matchTotp(secret, raw, now.getTime(), null) : null;
  if (step === null) return { ok: false, error: "Código incorreto. Confira o horário do celular e digite o código que aparece agora no aplicativo." };
  await attempt.succeeded();
  // A comparação com a chave pendente lida acima evita confirmar uma chave trocada no meio do caminho.
  const [confirmed] = await db
    .update(mfaFactors)
    .set({ secretEnc: factor.pendingSecretEnc!, confirmedAt: now, lastStep: step, revokedAt: null, revokedReason: null, pendingSecretEnc: null, pendingCreatedAt: null })
    .where(and(eq(mfaFactors.userId, userId), eq(mfaFactors.pendingSecretEnc, factor.pendingSecretEnc!)))
    .returning({ userId: mfaFactors.userId });
  if (!confirmed) return { ok: false, error: "Esta chave venceu. Recarregue a página para ver um QR code novo." };
  return { ok: true, renewed: Boolean(factor.confirmedAt) };
}

/**
 * Verifica o código do aplicativo (ou um código de recuperação/ativação) e libera esta sessão. O
 * código do aplicativo é gravado como usado de forma atômica (sem reuso, mesmo com dois pedidos ao
 * mesmo tempo); os outros valem uma única vez. Uma chave invalidada nunca é aceita.
 */
export async function verifyMfa(userId: string, sessionId: string, raw: unknown, now = new Date()): Promise<MfaResult<{ method: MfaMethod }>> {
  const attempt = await startMfaAttempt(userId);
  if (!attempt) return { ok: false, error: BLOCKED, blocked: true };
  let error = "Código incorreto ou já usado.";

  if (normalizeTotp(raw)) {
    const factor = await mfaFactor(userId);
    const state = totpStateOf(factor);
    if (state === "invalidado") error = "A chave deste aplicativo autenticador foi invalidada por segurança. Use uma passkey ou um código de recuperação e, depois, configure o aplicativo de novo.";
    const secret = state === "ativo" ? readSecret(factor!.secretEnc) : null;
    const step = secret ? matchTotp(secret, raw, now.getTime(), factor!.lastStep ?? null) : null;
    if (step !== null) {
      const [used] = await db
        .update(mfaFactors)
        .set({ lastStep: step })
        .where(and(eq(mfaFactors.userId, userId), isNull(mfaFactors.revokedAt), or(isNull(mfaFactors.lastStep), lt(mfaFactors.lastStep, step))))
        .returning({ userId: mfaFactors.userId });
      if (used) {
        await attempt.succeeded();
        await markSessionVerified(userId, sessionId, now);
        return { ok: true, method: "autenticador" };
      }
    }
  } else {
    const code = normalizeRecoveryCode(raw);
    if (code) {
      const [used] = await db
        .update(mfaRecoveryCodes)
        .set({ usedAt: now })
        .where(and(usableCode(userId, now), eq(mfaRecoveryCodes.codeHash, recoveryHash(userId, code))))
        .returning({ id: mfaRecoveryCodes.id });
      if (used) {
        await attempt.succeeded();
        await markSessionVerified(userId, sessionId, now);
        return { ok: true, method: "codigo_de_recuperacao" };
      }
    }
  }
  return { ok: false, error };
}

/** O token do servidor está configurado? (A tela só oferece esse caminho quando ele existe.) */
export function serverTokenConfigured(): boolean {
  return (process.env.ADMIN_SETUP_TOKEN?.trim().length ?? 0) >= SERVER_TOKEN_MIN;
}

export function serverTokenMatches(raw: unknown): boolean {
  const expected = process.env.ADMIN_SETUP_TOKEN?.trim() ?? "";
  const given = String(raw ?? "").trim();
  return expected.length >= SERVER_TOKEN_MIN && given.length > 0 && safeEqual(given, expected);
}

/** Confere o token do servidor dentro do limite de erros da conta, sem mudar a sessão. */
export async function checkServerToken(userId: string, raw: unknown): Promise<MfaResult<object>> {
  if (!serverTokenConfigured()) return { ok: false, error: "O token do servidor não está configurado na Vercel (ADMIN_SETUP_TOKEN).", blocked: true };
  const attempt = await startMfaAttempt(userId);
  if (!attempt) return { ok: false, error: BLOCKED, blocked: true };
  if (!serverTokenMatches(raw)) return { ok: false, error: "Token incorreto." };
  await attempt.succeeded();
  return { ok: true };
}

/**
 * Último recurso (primeira configuração ou perda de todos os aparelhos e códigos): prova de que a
 * pessoa controla o servidor, com o ADMIN_SETUP_TOKEN guardado na Vercel.
 */
export async function verifyServerToken(userId: string, sessionId: string, raw: unknown, now = new Date()): Promise<MfaResult<{ method: MfaMethod }>> {
  const result = await checkServerToken(userId, raw);
  if (!result.ok) return result;
  await markSessionVerified(userId, sessionId, now);
  return { ok: true, method: "token_do_servidor" };
}

/** Ao retirar o papel de administrador: nenhuma forma de verificação da conta continua valendo. */
export async function revokeAllVerification(userId: string, now = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(adminPasskeys).set({ revokedAt: now }).where(and(eq(adminPasskeys.userId, userId), isNull(adminPasskeys.revokedAt)));
    await tx.update(mfaFactors).set({ revokedAt: now, revokedReason: "papel_retirado", pendingSecretEnc: null, pendingCreatedAt: null }).where(eq(mfaFactors.userId, userId));
    await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
    await tx.update(sessions).set({ mfaVerifiedAt: null }).where(eq(sessions.userId, userId));
  });
}
