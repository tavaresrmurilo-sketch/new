import "server-only";
import { and, eq, gt, ne } from "drizzle-orm";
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
};

export async function createSession(userId: string): Promise<void> {
  const token = randomToken(32);
  const h = await headers();
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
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
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;
  // Expiração deslizante: renova a sessão no máximo uma vez por hora.
  if (Date.now() - row.lastSeenAt.getTime() > 3_600_000) {
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) })
      .where(eq(sessions.id, row.sessionId));
  }
  return {
    sessionId: row.sessionId,
    user: { id: row.id, email: row.email, name: row.name, birthDate: row.birthDate, consented: Boolean(row.termsAcceptedAt && row.healthConsentAt) },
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

export async function destroyOtherSessions(userId: string, currentSessionId: string): Promise<number> {
  const removed = await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.id, currentSessionId)))
    .returning({ id: sessions.id });
  return removed.length;
}
