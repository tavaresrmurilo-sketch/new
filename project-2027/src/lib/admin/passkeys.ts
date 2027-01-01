import "server-only";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { and, count, desc, eq, gt, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { type Attempt, overLimit, startAttempt, takeSlot } from "@/lib/auth/rate-limit";
import { hashToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { adminPasskeys, webauthnChallenges } from "@/lib/db/schema";
import { markSessionVerified, unverifyOtherSessions } from "./mfa";
import { passkeyLabel } from "./passkey-labels";
import { relyingParty } from "./webauthn-config";

/**
 * Passkeys (WebAuthn/FIDO2) do painel administrativo, com a biblioteca SimpleWebAuthn. O servidor
 * confere em toda cerimônia: desafio (único, desta sessão, com prazo e de uso único), origem, RP ID,
 * assinatura e a verificação da pessoa pelo aparelho (Face ID, digital, PIN). A biometria e a chave
 * privada nunca saem do aparelho: aqui só fica a chave pública.
 */

export const CHALLENGE_TTL_MS = 5 * 60_000;
export const MAX_PASSKEYS = 10;
const CEREMONY_TIMEOUT_MS = 120_000;
/** ES256 (iPhone, Android, Samsung, Mac), RS256 (Windows Hello com TPM) e EdDSA (chaves de segurança). */
const ALGORITHMS = [-7, -257, -8];
const LIMITS = { failures: 10, failureMinutes: 15, challengesPerHour: 60 };

export type PasskeyPurpose = "cadastro" | "verificacao";
export type PasskeyFailure = "bloqueado" | "formato" | "desafio" | "credencial" | "clonagem" | "verificacao" | "limite" | "duplicada";
export type PasskeyResult<T> = ({ ok: true } & T) | { ok: false; reason: PasskeyFailure; error: string };

/** Por sessão, e não por conta: uma assinatura não dá para adivinhar, e assim quem entrasse no e-mail
 *  do administrador não conseguiria travar a passkey dele errando de propósito em outro aparelho. */
const failureKey = (sessionId: string) => `passkey:${sessionId}`;
const challengeKey = (sessionId: string) => `passkey-desafio:${sessionId}`;
const challengeHash = (purpose: PasskeyPurpose, challenge: string) => hashToken(`webauthn:${purpose}:${challenge}`);
/** Identificador da conta entregue ao aparelho: os 16 bytes do UUID aleatório, sem dado pessoal. */
const userHandle = (userId: string) => new Uint8Array(Buffer.from(userId.replaceAll("-", ""), "hex"));

const MESSAGES: Record<PasskeyFailure, string> = {
  bloqueado: "Muitas tentativas com passkey. Aguarde 15 minutos ou use outra forma de verificação.",
  formato: "Não foi possível ler a resposta do aparelho. Tente de novo.",
  desafio: "O pedido venceu ou já foi usado. Toque no botão para tentar de novo.",
  credencial: "Este aparelho não está autorizado ou foi revogado. Use outra forma de verificação.",
  clonagem: "A passkey deste aparelho não passou na conferência de segurança. Use outra forma de verificação e revogue este aparelho.",
  verificacao: "O aparelho não confirmou a sua identidade. Use o Face ID, a digital ou o bloqueio de tela e tente de novo.",
  limite: `Você já tem ${MAX_PASSKEYS} aparelhos autorizados. Revogue um antes de cadastrar outro.`,
  duplicada: "Este aparelho já está cadastrado.",
};

const b64 = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9_-]+$/);
const credentialBase = { id: b64(2048), rawId: b64(2048), type: z.literal("public-key"), clientExtensionResults: z.record(z.string(), z.unknown()).default({}), authenticatorAttachment: z.string().max(40).optional() };
const authenticationSchema = z.object({
  ...credentialBase,
  response: z.object({ clientDataJSON: b64(8192), authenticatorData: b64(8192), signature: b64(8192), userHandle: b64(200).optional() }),
});
const registrationSchema = z.object({
  ...credentialBase,
  response: z.object({ clientDataJSON: b64(8192), attestationObject: b64(65_536), transports: z.array(z.string().max(30)).max(10).default([]) }),
});

const failureLimit = (sessionId: string) => [{ key: failureKey(sessionId), limit: LIMITS.failures, minutes: LIMITS.failureMinutes }];

/** Pode pedir um desafio? Sem erros demais nesta sessão e dentro dos pedidos por hora. */
async function mayAsk(sessionId: string): Promise<boolean> {
  return !(await overLimit(db, failureLimit(sessionId), false)) && takeSlot(challengeKey(sessionId), LIMITS.challengesPerHour, 60);
}

/** A tentativa já conta como erro; "limite" e "duplicada" são só avisos e saem da contagem. */
async function reject(reason: PasskeyFailure, attempt?: Attempt): Promise<{ ok: false; reason: PasskeyFailure; error: string }> {
  if (attempt && (reason === "limite" || reason === "duplicada")) await attempt.cancel();
  return { ok: false, reason, error: MESSAGES[reason] };
}

/** As passkeys desta conta cadastradas no endereço em uso. */
async function activePasskeys(userId: string) {
  const { id: rpId } = await relyingParty();
  return db
    .select()
    .from(adminPasskeys)
    .where(and(eq(adminPasskeys.userId, userId), isNull(adminPasskeys.revokedAt), eq(adminPasskeys.rpId, rpId)));
}

/** Guarda o desafio desta sessão (só o HMAC). Um pedido novo substitui o anterior, que deixa de valer. */
async function saveChallenge(userId: string, sessionId: string, purpose: PasskeyPurpose, challenge: string, now: Date) {
  const values = { userId, challengeHash: challengeHash(purpose, challenge), expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS) };
  await db
    .insert(webauthnChallenges)
    .values({ sessionId, purpose, ...values })
    .onConflictDoUpdate({ target: [webauthnChallenges.sessionId, webauthnChallenges.purpose], set: values });
}

/**
 * Consome o desafio da resposta: apaga a linha numa única instrução, então dois pedidos ao mesmo
 * tempo nunca aproveitam o mesmo desafio. Só vale o desafio desta sessão, desta conta, desta
 * finalidade e dentro do prazo. É consumido mesmo que a conferência seguinte falhe.
 */
async function consumeChallenge(userId: string, sessionId: string, purpose: PasskeyPurpose, clientDataJSON: string, now: Date): Promise<string | null> {
  let challenge: unknown;
  try {
    challenge = (JSON.parse(Buffer.from(clientDataJSON, "base64url").toString("utf8")) as { challenge?: unknown }).challenge;
  } catch {
    return null;
  }
  if (typeof challenge !== "string" || challenge.length > 200) return null;
  const [used] = await db
    .delete(webauthnChallenges)
    .where(
      and(
        eq(webauthnChallenges.sessionId, sessionId),
        eq(webauthnChallenges.purpose, purpose),
        eq(webauthnChallenges.userId, userId),
        eq(webauthnChallenges.challengeHash, challengeHash(purpose, challenge)),
        gt(webauthnChallenges.expiresAt, now),
      ),
    )
    .returning({ sessionId: webauthnChallenges.sessionId });
  return used ? challenge : null;
}

/* -------------------------------- Cadastro -------------------------------- */

/** Opções para cadastrar um aparelho. Quem chama já garantiu a verificação recente (requireAdmin). */
export async function passkeyRegistrationOptions(
  user: { id: string; email: string; name: string },
  sessionId: string,
  now = new Date(),
): Promise<PasskeyResult<{ options: PublicKeyCredentialCreationOptionsJSON }>> {
  if (!(await mayAsk(sessionId))) return reject("bloqueado");
  const existing = await activePasskeys(user.id);
  if (existing.length >= MAX_PASSKEYS) return reject("limite");
  const rp = await relyingParty();
  const options = await generateRegistrationOptions({
    rpName: rp.name,
    rpID: rp.id,
    userID: userHandle(user.id),
    userName: user.email,
    userDisplayName: user.name,
    attestationType: "none",
    timeout: CEREMONY_TIMEOUT_MS,
    // O aparelho que já tem passkey desta conta recusa criar outra (evita duplicatas).
    excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    supportedAlgorithmIDs: ALGORITHMS,
  });
  await saveChallenge(user.id, sessionId, "cadastro", options.challenge, now);
  return { ok: true, options };
}

export async function registerPasskey(
  userId: string,
  sessionId: string,
  raw: unknown,
  label: unknown,
  now = new Date(),
): Promise<PasskeyResult<{ id: string; label: string; synced: boolean }>> {
  const attempt = await startAttempt(failureLimit(sessionId));
  if (!attempt) return reject("bloqueado");
  const parsed = registrationSchema.safeParse(raw);
  if (!parsed.success) return reject("formato", attempt);
  const response = parsed.data as RegistrationResponseJSON;
  const challenge = await consumeChallenge(userId, sessionId, "cadastro", response.response.clientDataJSON, now);
  if (!challenge) return reject("desafio", attempt);

  const rp = await relyingParty();
  let info;
  try {
    const result = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      requireUserVerification: true,
      supportedAlgorithmIDs: ALGORITHMS,
    });
    if (!result.verified || !result.registrationInfo.userVerified) return reject("verificacao", attempt);
    info = result.registrationInfo;
  } catch {
    // O motivo técnico não vai para a tela nem para os registros (a mensagem traz o desafio).
    return reject("verificacao", attempt);
  }

  const [{ n }] = (await db
    .select({ n: count() })
    .from(adminPasskeys)
    .where(and(eq(adminPasskeys.userId, userId), isNull(adminPasskeys.revokedAt)))) as [{ n: number }];
  if (n >= MAX_PASSKEYS) return reject("limite", attempt);
  // Informado pelo aparelho: a passkey já está copiada para a conta dele (iCloud, Google...).
  const synced = info.credentialBackedUp;
  const [created] = await db
    .insert(adminPasskeys)
    .values({
      userId,
      credentialId: info.credential.id,
      publicKey: Buffer.from(info.credential.publicKey).toString("base64url"),
      counter: info.credential.counter,
      transports: (info.credential.transports ?? []).slice(0, 10),
      rpId: rp.id,
      aaguid: info.aaguid || null,
      synced,
      label: passkeyLabel(label),
      createdAt: now,
    })
    .onConflictDoNothing({ target: adminPasskeys.credentialId })
    .returning({ id: adminPasskeys.id, label: adminPasskeys.label });
  if (!created) return reject("duplicada", attempt);
  // Cadastrar também provou a identidade agora (Face ID, digital ou PIN).
  await attempt.succeeded();
  await markSessionVerified(userId, sessionId, now);
  return { ok: true, ...created, synced };
}

/* ------------------------------- Verificação ------------------------------ */

export async function passkeyAuthenticationOptions(userId: string, sessionId: string, now = new Date()): Promise<PasskeyResult<{ options: PublicKeyCredentialRequestOptionsJSON }>> {
  if (!(await mayAsk(sessionId))) return reject("bloqueado");
  const passkeys = await activePasskeys(userId);
  if (passkeys.length === 0) return { ok: false, reason: "credencial", error: MESSAGES.credencial };
  const options = await generateAuthenticationOptions({
    rpID: (await relyingParty()).id,
    allowCredentials: passkeys.map((p) => ({ id: p.credentialId, transports: p.transports })),
    userVerification: "required",
    timeout: CEREMONY_TIMEOUT_MS,
  });
  await saveChallenge(userId, sessionId, "verificacao", options.challenge, now);
  return { ok: true, options };
}

export async function verifyPasskey(userId: string, sessionId: string, raw: unknown, now = new Date()): Promise<PasskeyResult<{ id: string; label: string }>> {
  const attempt = await startAttempt(failureLimit(sessionId));
  if (!attempt) return reject("bloqueado");
  const parsed = authenticationSchema.safeParse(raw);
  if (!parsed.success) return reject("formato", attempt);
  const response = parsed.data as AuthenticationResponseJSON;
  const challenge = await consumeChallenge(userId, sessionId, "verificacao", response.response.clientDataJSON, now);
  if (!challenge) return reject("desafio", attempt);

  // A credencial precisa ser desta conta e não estar revogada: a passkey de outra pessoa não serve.
  const passkey = (await activePasskeys(userId)).find((p) => p.credentialId === response.id);
  if (!passkey) return reject("credencial", attempt);
  const handle = response.response.userHandle;
  if (handle && handle !== Buffer.from(userHandle(userId)).toString("base64url")) return reject("credencial", attempt);

  const rp = await relyingParty();
  let newCounter: number;
  let synced: boolean;
  try {
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      requireUserVerification: true,
      credential: { id: passkey.credentialId, publicKey: new Uint8Array(Buffer.from(passkey.publicKey, "base64url")), counter: passkey.counter, transports: passkey.transports },
    });
    if (!result.verified || !result.authenticationInfo.userVerified) return reject("verificacao", attempt);
    newCounter = result.authenticationInfo.newCounter;
    synced = result.authenticationInfo.credentialBackedUp;
  } catch (error) {
    // Contador que não avança: a mesma chave pode estar em dois lugares (aparelho clonado).
    return reject(error instanceof Error && /counter/i.test(error.message) ? "clonagem" : "verificacao", attempt);
  }

  // Só libera se o aparelho continua autorizado e ninguém usou o mesmo contador no meio do caminho.
  const [updated] = await db
    .update(adminPasskeys)
    .set({ counter: newCounter, synced, lastUsedAt: now })
    .where(and(eq(adminPasskeys.id, passkey.id), eq(adminPasskeys.userId, userId), isNull(adminPasskeys.revokedAt), eq(adminPasskeys.counter, passkey.counter)))
    .returning({ id: adminPasskeys.id, label: adminPasskeys.label });
  if (!updated) return reject("credencial", attempt);
  await attempt.succeeded();
  await markSessionVerified(userId, sessionId, now);
  return { ok: true, ...updated };
}

/* ------------------------------- Dispositivos ------------------------------ */

/** Aparelhos da conta para a tela (sem chave pública nem identificador da credencial). */
export async function listPasskeys(userId: string) {
  return db
    .select({
      id: adminPasskeys.id,
      label: adminPasskeys.label,
      aaguid: adminPasskeys.aaguid,
      synced: adminPasskeys.synced,
      createdAt: adminPasskeys.createdAt,
      lastUsedAt: adminPasskeys.lastUsedAt,
      revokedAt: adminPasskeys.revokedAt,
    })
    .from(adminPasskeys)
    .where(eq(adminPasskeys.userId, userId))
    .orderBy(desc(adminPasskeys.createdAt));
}

/** Revoga um aparelho da própria conta. As outras sessões precisam se verificar de novo no painel. */
export async function revokePasskey(userId: string, sessionId: string, id: string, now = new Date()): Promise<{ label: string; credentialId: string } | null> {
  const [row] = await db
    .update(adminPasskeys)
    .set({ revokedAt: now })
    .where(and(eq(adminPasskeys.id, id), eq(adminPasskeys.userId, userId), isNull(adminPasskeys.revokedAt)))
    .returning({ label: adminPasskeys.label, credentialId: adminPasskeys.credentialId });
  if (!row) return null;
  await unverifyOtherSessions(userId, sessionId);
  return row;
}

export async function renamePasskey(userId: string, id: string, label: unknown): Promise<{ from: string; to: string } | null> {
  const [current] = await db.select({ label: adminPasskeys.label }).from(adminPasskeys).where(and(eq(adminPasskeys.id, id), eq(adminPasskeys.userId, userId), isNull(adminPasskeys.revokedAt))).limit(1);
  if (!current) return null;
  const to = passkeyLabel(label, current.label);
  await db.update(adminPasskeys).set({ label: to }).where(and(eq(adminPasskeys.id, id), eq(adminPasskeys.userId, userId)));
  return { from: current.label, to };
}

/** Limpeza diária: desafios vencidos e aparelhos revogados há mais de 1 ano (o prazo da auditoria). */
export async function purgePasskeys(now = new Date()): Promise<void> {
  await db.delete(webauthnChallenges).where(lt(webauthnChallenges.expiresAt, now));
  await db.delete(adminPasskeys).where(lt(adminPasskeys.revokedAt, new Date(now.getTime() - 365 * 86_400_000)));
}
