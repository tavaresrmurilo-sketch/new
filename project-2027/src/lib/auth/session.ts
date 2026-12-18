import "server-only";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { hashToken, randomToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { profiles, sessions, users, type Profile } from "@/lib/db/schema";

export const SESSION_COOKIE = "p27_session";
const SESSION_DAYS = 30;
const COOKIE_MAX_AGE = 60 * 60 * 24 * 180;

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  birthDate: string | null;
  /** Aceitou os Termos/Privacidade e autorizou o uso de dados de saúde (contas antigas podem não ter). */
  consented: boolean;
  /** E-mail confirmado pelo link (ou pelo Google). */
  emailVerified: boolean;
  /** false nas contas criadas pelo Google que ainda não definiram senha. */
  passwordSet: boolean;
  /** Menor de idade aguardando a confirmação do responsável pelo e-mail enviado. */
  guardianPending: boolean;
  /** "pessoa" (usa o app) ou "responsavel" (conta só para o painel da família). */
  kind: "pessoa" | "responsavel";
  /** Exclusão da conta pedida pelo responsável (data em que acontece), se houver. */
  deletionScheduledFor: Date | null;
};

export type SessionMethod = "senha" | "google" | "link" | "codigo";

export async function createSession(userId: string, method: SessionMethod = "senha"): Promise<void> {
  const token = randomToken(32);
  const h = await headers();
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
    method,
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

/** Sessão atual (uma consulta por requisição graças ao cache do React). */
export const getSession = cache(async (): Promise<{ sessionId: string; user: SessionUser } | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 200) return null;
  const tokenHash = hashToken(token);
  const [row] = await db
    .select({
      sessionId: sessions.id,
      lastSeenAt: sessions.lastSeenAt,
      id: users.id,
      email: users.email,
      name: users.name,
      birthDate: users.birthDate,
      termsAcceptedAt: users.termsAcceptedAt,
      healthConsentAt: users.healthConsentAt,
      emailVerifiedAt: users.emailVerifiedAt,
      passwordSet: users.passwordSet,
      guardianEmail: users.guardianEmail,
      guardianConfirmedAt: users.guardianConfirmedAt,
      kind: users.kind,
      deletionScheduledFor: users.deletionScheduledFor,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date()), isNull(users.suspendedAt)))
    .limit(1);
  if (!row) return null;
  // Expiração deslizante e "visto por último" (usado em "ativos agora"): no máximo a cada 5 minutos.
  if (Date.now() - row.lastSeenAt.getTime() > 5 * 60_000) {
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) })
      .where(eq(sessions.id, row.sessionId));
  }
  return {
    sessionId: row.sessionId,
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      birthDate: row.birthDate,
      consented: Boolean(row.termsAcceptedAt && row.healthConsentAt),
      emailVerified: Boolean(row.emailVerifiedAt),
      passwordSet: row.passwordSet,
      guardianPending: Boolean(row.guardianEmail && !row.guardianConfirmedAt),
      kind: row.kind === "responsavel" ? "responsavel" : "pessoa",
      deletionScheduledFor: row.deletionScheduledFor,
    },
  };
});

export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  return session.user;
}

export const getProfile = cache(async (userId: string): Promise<Profile | null> => {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return row ?? null;
});

/** Conta pronta para usar o app: configuração concluída, idade informada e aceites registrados. */
export function needsOnboarding(user: SessionUser, profile: Profile | null): boolean {
  return !profile?.onboardedAt || !user.birthDate || !user.consented;
}

/**
 * Usuário + perfil completo; envia para a configuração inicial se ainda não foi concluída — ou
 * se a conta é anterior ao cadastro público e ainda não tem data de nascimento e aceites.
 */
export async function requireProfile(): Promise<{ user: SessionUser; profile: Profile }> {
  const user = await requireUser();
  // Conta de responsável (só para o painel da família): não tem perfil de saúde.
  if (user.kind === "responsavel") redirect("/familia");
  const profile = await getProfile(user.id);
  if (!profile || needsOnboarding(user, profile)) redirect("/onboarding");
  return { user, profile };
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  jar.delete(SESSION_COOKIE);
}

/** Encerra todas as sessões da conta (todos os aparelhos, inclusive o atual). */
export async function destroyAllSessions(userId: string): Promise<number> {
  const removed = await db.delete(sessions).where(eq(sessions.userId, userId)).returning({ id: sessions.id });
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  return removed.length;
}

export async function destroyOtherSessions(userId: string, currentSessionId: string): Promise<number> {
  const removed = await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.id, currentSessionId)))
    .returning({ id: sessions.id });
  return removed.length;
}
