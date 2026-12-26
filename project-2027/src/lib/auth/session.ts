import "server-only";
import { and, desc, eq, gt, isNotNull, isNull, ne, not, or, type SQL } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { afterResponse } from "@/lib/after-response";
import { hashToken, randomToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { profiles, pushSubscriptions, sessions, users, type Profile } from "@/lib/db/schema";
import { LIMITS } from "@/lib/limits";

export const SESSION_COOKIE = "p27_session";
const DAY_MS = 86_400_000;
/** Sem uso por 30 dias, a sessão acaba (cada visita renova). */
const SESSION_DAYS = 30;
/** Mesmo em uso, dura no máximo 180 dias: depois é preciso entrar de novo. */
const SESSION_MAX_DAYS = 180;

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

export type Session = {
  sessionId: string;
  /** Quando a pessoa entrou neste aparelho (um login recente vale como prova de identidade). */
  signedInAt: Date;
  user: SessionUser;
};

/** Sessões que ainda valem: usadas nos últimos 30 dias e abertas há no máximo 180. */
export function liveSession(now = new Date()): SQL {
  return and(gt(sessions.expiresAt, now), gt(sessions.createdAt, new Date(now.getTime() - SESSION_MAX_DAYS * DAY_MS)))!;
}

/** Limpeza diária: sessões vencidas. As notificações do aparelho continuam (a pessoa não saiu dele). */
export async function purgeSessions(now = new Date()): Promise<void> {
  await db.delete(sessions).where(not(liveSession(now)));
}

async function setSessionCookie(token: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: (SESSION_MAX_DAYS * DAY_MS) / 1000,
  });
}

export async function createSession(userId: string, method: SessionMethod = "senha"): Promise<void> {
  const previous = await sessionInCookie();
  const token = randomToken(32);
  const h = await headers();
  const [created] = await db
    .insert(sessions)
    .values({
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_DAYS * DAY_MS),
      userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
      method,
    })
    .returning({ id: sessions.id });
  // A sessão que estava aberta neste navegador acaba. Se era da mesma conta, as notificações continuam.
  if (previous) {
    if (previous.userId === userId) await db.update(pushSubscriptions).set({ sessionId: created!.id }).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.sessionId, previous.id)));
    await endSession(previous.userId, previous.id);
  }
  const extra = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId)).orderBy(desc(sessions.lastSeenAt)).offset(LIMITS.sessions);
  for (const old of extra) await endSession(userId, old.id);
  await setSessionCookie(token);
}

/**
 * Troca o segredo da sessão ao ganhar um privilégio (verificar-se no painel administrativo): um
 * cookie copiado antes deste momento deixa de valer, em vez de ganhar o acesso junto.
 */
export async function renewSessionToken(sessionId: string): Promise<void> {
  const token = randomToken(32);
  await db.update(sessions).set({ tokenHash: hashToken(token) }).where(eq(sessions.id, sessionId));
  await setSessionCookie(token);
}

/**
 * Sessão e perfil de quem está neste aparelho, numa consulta só (uma por requisição, graças ao cache do React).
 * É a primeira coisa que toda tela espera: cada ida a mais ao banco aqui atrasa o app inteiro.
 */
const loadAccount = cache(async (): Promise<{ session: Session; profile: Profile | null } | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 200) return null;
  const tokenHash = hashToken(token);
  const [row] = await db
    .select({
      sessionId: sessions.id,
      signedInAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      id: users.id,
      email: users.email,
      name: users.name,
      birthDate: users.birthDate,
      termsAcceptedAt: users.termsAcceptedAt,
      healthConsentAt: users.healthConsentAt,
      emailVerifiedAt: users.emailVerifiedAt,
      passwordSet: users.passwordSet,
      guardianInvited: isNotNull(users.guardianEmail).mapWith(Boolean),
      guardianConfirmedAt: users.guardianConfirmedAt,
      kind: users.kind,
      deletionScheduledFor: users.deletionScheduledFor,
      profile: profiles,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), liveSession(), isNull(users.suspendedAt)))
    .limit(1);
  if (!row) return null;
  // Expiração deslizante e "visto por último" (usado em "ativos agora"): no máximo a cada 5 minutos, sem fazer a pessoa esperar.
  if (Date.now() - row.lastSeenAt.getTime() > 5 * 60_000) {
    afterResponse("sessao:uso", () =>
      db
        .update(sessions)
        .set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY_MS) })
        .where(eq(sessions.id, row.sessionId)),
    );
  }
  const session: Session = {
    sessionId: row.sessionId,
    signedInAt: row.signedInAt,
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      birthDate: row.birthDate,
      consented: Boolean(row.termsAcceptedAt && row.healthConsentAt),
      emailVerified: Boolean(row.emailVerifiedAt),
      passwordSet: row.passwordSet,
      guardianPending: row.guardianInvited && !row.guardianConfirmedAt,
      kind: row.kind === "responsavel" ? "responsavel" : "pessoa",
      deletionScheduledFor: row.deletionScheduledFor,
    },
  };
  return { session, profile: row.profile };
});

/** Sessão atual. */
export async function getSession(): Promise<Session | null> {
  return (await loadAccount())?.session ?? null;
}

export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  return session.user;
}

/** Perfil de saúde da pessoa. O de quem está neste aparelho já veio junto com a sessão. */
export const getProfile = cache(async (userId: string): Promise<Profile | null> => {
  const account = await loadAccount();
  if (account?.session.user.id === userId) return account.profile;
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
  const account = await loadAccount();
  if (!account) redirect("/entrar");
  const { user } = account.session;
  // Conta de responsável (só para o painel da família): não tem perfil de saúde.
  if (user.kind === "responsavel") redirect("/familia");
  const { profile } = account;
  if (!profile || needsOnboarding(user, profile)) redirect("/onboarding");
  return { user, profile };
}

/**
 * Encerrar uma sessão também desliga as notificações do mesmo aparelho: elas mostram dados pessoais
 * e não podem continuar chegando a um celular de onde a pessoa saiu. Ao entrar de novo, o aparelho
 * reativa sozinho as que já estavam permitidas (push-sync.tsx).
 */
export async function endSession(userId: string, sessionId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const ended = await tx.delete(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId))).returning({ id: sessions.id });
    if (ended.length > 0) await tx.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.sessionId, sessionId)));
    return ended.length > 0;
  });
}

async function sessionInCookie(): Promise<{ id: string; userId: string } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await db.select({ id: sessions.id, userId: sessions.userId }).from(sessions).where(eq(sessions.tokenHash, hashToken(token))).limit(1);
  return row ?? null;
}

export async function destroySession(): Promise<void> {
  const current = await sessionInCookie();
  if (current) await endSession(current.userId, current.id);
  (await cookies()).delete(SESSION_COOKIE);
}

/** Encerra todas as sessões da conta (menos `keep`) e as notificações dos outros aparelhos. */
export async function endAllSessions(userId: string, keep?: string): Promise<number> {
  return db.transaction(async (tx) => {
    const ended = await tx
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), keep ? ne(sessions.id, keep) : undefined))
      .returning({ id: sessions.id });
    await tx
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, userId), keep ? or(isNull(pushSubscriptions.sessionId), ne(pushSubscriptions.sessionId, keep)) : undefined));
    return ended.length;
  });
}

/** Sair de todos os aparelhos, inclusive deste. */
export async function destroyAllSessions(userId: string): Promise<number> {
  const ended = await endAllSessions(userId);
  (await cookies()).delete(SESSION_COOKIE);
  return ended;
}

export function destroyOtherSessions(userId: string, currentSessionId: string): Promise<number> {
  return endAllSessions(userId, currentSessionId);
}
