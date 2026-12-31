import "server-only";
import { isMinorAccount } from "@/lib/family/service";
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { APP_NAME } from "@/lib/brand";
import { db } from "@/lib/db";
import { referrals, users } from "@/lib/db/schema";
import { notify, pushAllowed } from "@/lib/notifications";
import {
  decideReferral,
  emailIdentity,
  INVITE_MILESTONES,
  normalizeReferralCode,
  REFERRAL_RULES,
  referralCodeFrom,
} from "@/lib/referral-rules";
import { safeErrorMessage } from "@/lib/safe-log";

/** Cookie com o código do convite (aberto por /convite/CODIGO), lido no cadastro e apagado depois. */
export const REFERRAL_COOKIE = "p27_convite";
export const REFERRAL_COOKIE_MAX_AGE = 30 * 86_400;

const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "23505";

/** Código próprio da pessoa (criado na primeira vez, sem repetir o de ninguém). */
export async function getOrCreateReferralCode(userId: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const [current] = await db.select({ code: users.referralCode }).from(users).where(eq(users.id, userId)).limit(1);
    if (!current) throw new Error("Conta não encontrada.");
    if (current.code) return current.code;
    try {
      const [row] = await db
        .update(users)
        .set({ referralCode: referralCodeFrom(randomBytes(8)) })
        .where(and(eq(users.id, userId), isNull(users.referralCode)))
        .returning({ code: users.referralCode });
      if (row?.code) return row.code;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error; // código já usado por outra pessoa: sorteia de novo
    }
  }
  throw new Error("Não foi possível criar o código de convite. Tente novamente.");
}

/** Quem é dono de um código (só contas ativas convidam). */
export async function findReferrer(code: unknown): Promise<{ id: string; email: string } | null> {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return null;
  const [row] = await db
    .select({ id: users.id, email: users.email, suspendedAt: users.suspendedAt })
    .from(users)
    .where(eq(users.referralCode, normalized))
    .limit(1);
  // Menores não participam do programa de convites (proteção contra exploração comercial).
  if (!row || row.suspendedAt || (await isMinorAccount(row.id))) return null;
  return { id: row.id, email: row.email };
}

/**
 * Registra que uma conta recém-criada veio de um convite. As barreiras contra fraude decidem na hora
 * se ele já nasce sem valer (mesma pessoa, conta de teste, muitos cadastros da mesma rede ou no mesmo
 * dia). Nunca lança erro: o cadastro não pode falhar por causa do convite.
 */
export async function attachReferral(input: { referredId: string; referredEmail: string; code: unknown; ipHash: string; isTest: boolean; now?: Date }): Promise<void> {
  try {
    const code = normalizeReferralCode(input.code);
    if (!code) return;
    const referrer = await findReferrer(code);
    if (!referrer || referrer.id === input.referredId) return;
    const now = input.now ?? new Date();
    let reason: string | null = null;
    if (input.isTest) reason = "conta_teste";
    // Cadastro de menor de 18 não gera benefício para quem convidou.
    else if (await isMinorAccount(input.referredId)) reason = "menor_de_idade";
    else if (emailIdentity(referrer.email) === emailIdentity(input.referredEmail)) reason = "propria_conta";
    else {
      const [[sameNetwork], [lastDay]] = await Promise.all([
        db
          .select({ n: count() })
          .from(referrals)
          .where(and(eq(referrals.referrerId, referrer.id), eq(referrals.ipHash, input.ipHash), gte(referrals.createdAt, new Date(now.getTime() - 30 * 86_400_000)))),
        db
          .select({ n: count() })
          .from(referrals)
          .where(and(eq(referrals.referrerId, referrer.id), gte(referrals.createdAt, new Date(now.getTime() - 86_400_000)))),
      ]);
      if ((sameNetwork?.n ?? 0) >= REFERRAL_RULES.perNetworkPer30Days) reason = "mesma_rede";
      else if ((lastDay?.n ?? 0) >= REFERRAL_RULES.perReferrerPerDay) reason = "limite_diario";
    }
    await db
      .insert(referrals)
      .values({
        referrerId: referrer.id,
        referredId: input.referredId,
        code,
        status: reason ? "invalida" : "pendente",
        reason,
        ipHash: input.ipHash,
        createdAt: now,
        decidedAt: reason ? now : null,
      })
      .onConflictDoNothing();
  } catch (error) {
    console.error("[indicacoes] falha ao registrar o convite", safeErrorMessage(error));
  }
}

/**
 * Decide os convites pendentes: valem quando a pessoa concluiu a configuração inicial e usou o app
 * em 2 dias diferentes nos primeiros 14 dias; depois disso, sem uso, deixam de valer. Roda na tarefa
 * diária e quando a pessoa abre "Convidar amigos" (só os convites dela).
 */
export async function evaluateReferrals(now = new Date(), referrerId?: string): Promise<{ validated: number; expired: number }> {
  const result = await db.execute<{ id: string; referrer_id: string; created_at: string | Date; onboarded: boolean; active_days: string | number }>(sql`
    select r.id, r.referrer_id, r.created_at,
      exists (select 1 from profiles p where p.user_id = r.referred_id and p.onboarded_at is not null) as onboarded,
      (select count(distinct d.date) from daily_activity d
        where d.user_id = r.referred_id and d.date <= (r.created_at + make_interval(days => ${REFERRAL_RULES.windowDays}))::date) as active_days
    from referrals r
    where r.status = 'pendente' ${referrerId ? sql`and r.referrer_id = ${referrerId}` : sql``}
    limit 2000
  `);
  let validated = 0;
  let expired = 0;
  for (const row of result.rows) {
    const decision = decideReferral({ createdAt: new Date(row.created_at), now, onboarded: Boolean(row.onboarded), activeDays: Number(row.active_days) });
    if (decision.status === "pendente") continue;
    const changed = await db
      .update(referrals)
      .set({ status: decision.status, reason: decision.reason ?? null, decidedAt: now })
      .where(and(eq(referrals.id, row.id), eq(referrals.status, "pendente")))
      .returning({ id: referrals.id });
    if (decision.status === "valida") {
      validated++;
      // Avisa quem convidou (sem dizer quem entrou); falha no aviso não desfaz a validação.
      if (changed.length > 0) await notifyReferralValidated(row.referrer_id, row.id, now).catch((err) => console.error("[convites] aviso", safeErrorMessage(err)));
    } else expired++;
  }
  return { validated, expired };
}

/** Central de notificações (e celular, se a pessoa permitir): um convite foi validado. */
async function notifyReferralValidated(referrerId: string, referralId: string, now: Date): Promise<void> {
  await notify(
    referrerId,
    {
      category: "convites",
      title: "Convite validado",
      body: `Uma pessoa que você convidou já está usando o ${APP_NAME}. Obrigado por indicar!`,
      url: "/convites",
      tag: "convite",
      dedupeKey: `convite:${referralId}`,
    },
    { push: await pushAllowed(referrerId, "invites"), now },
  );
}

export type ReferralStats = {
  total: number;
  valid: number;
  pending: number;
  invalid: number;
  milestones: Array<{ key: string; title: string; description: string; target: number; current: number; unlocked: boolean }>;
};

/** Contagens dos convites de uma pessoa (sem nomes nem dados de quem entrou). */
export async function referralStats(userId: string): Promise<ReferralStats> {
  const rows = await db.select({ status: referrals.status, n: count() }).from(referrals).where(eq(referrals.referrerId, userId)).groupBy(referrals.status);
  const by = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
  const valid = by("valida");
  return {
    total: rows.reduce((t, r) => t + r.n, 0),
    valid,
    pending: by("pendente"),
    invalid: by("invalida"),
    milestones: INVITE_MILESTONES.map((m) => ({ ...m, current: Math.min(valid, m.target), unlocked: valid >= m.target })),
  };
}

/* ------------------------------ Painel administrativo ------------------------------ */

export type ReferralOverview = {
  total: number;
  valid: number;
  pending: number;
  invalid: number;
  reasons: Array<{ reason: string; n: number }>;
  /** Cadastros reais no período e quantos vieram de convite. */
  signups: number;
  fromReferral: number;
  byDay: Array<{ date: string; value: number }>;
  top: Array<{ id: string; name: string; email: string; valid: number; total: number }>;
};

/** Indicações nos últimos `days` dias (contas de teste ficam de fora dos totais). */
export async function referralOverview(days = 30, now = new Date()): Promise<ReferralOverview> {
  const since = new Date(now.getTime() - days * 86_400_000);
  const referred = sql`exists (select 1 from users u where u.id = ${referrals.referredId} and u.is_test = false)`;
  const [statusRows, reasonRows, signupRows, dayRows, topRows] = await Promise.all([
    db.select({ status: referrals.status, n: count() }).from(referrals).where(and(gte(referrals.createdAt, since), referred)).groupBy(referrals.status),
    db
      .select({ reason: referrals.reason, n: count() })
      .from(referrals)
      .where(and(gte(referrals.createdAt, since), eq(referrals.status, "invalida")))
      .groupBy(referrals.reason),
    db
      .select({ fromReferral: sql<number>`count(*) filter (where ${users.signupSource} = 'indicacao' or exists (select 1 from referrals r where r.referred_id = ${users.id}))`.mapWith(Number), n: count() })
      .from(users)
      .where(and(eq(users.isTest, false), gte(users.createdAt, since))),
    db
      .select({ date: sql<string>`to_char(${referrals.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`, n: count() })
      .from(referrals)
      .where(and(gte(referrals.createdAt, since), referred))
      .groupBy(sql`1`)
      .orderBy(sql`1`),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        valid: sql<number>`count(*) filter (where ${referrals.status} = 'valida')`.mapWith(Number),
        total: count(),
      })
      .from(referrals)
      .innerJoin(users, eq(users.id, referrals.referrerId))
      .where(gte(referrals.createdAt, since))
      .groupBy(users.id, users.name, users.email)
      .orderBy(desc(sql`count(*) filter (where ${referrals.status} = 'valida')`), desc(count()))
      .limit(10),
  ]);
  const by = (s: string) => statusRows.find((r) => r.status === s)?.n ?? 0;
  const byDayMap = new Map(dayRows.map((r) => [r.date, r.n]));
  const byDay: Array<{ date: string; value: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    byDay.push({ date, value: byDayMap.get(date) ?? 0 });
  }
  return {
    total: statusRows.reduce((t, r) => t + r.n, 0),
    valid: by("valida"),
    pending: by("pendente"),
    invalid: by("invalida"),
    reasons: reasonRows.map((r) => ({ reason: r.reason ?? "outro", n: r.n })).sort((a, b) => b.n - a.n),
    signups: signupRows[0]?.n ?? 0,
    fromReferral: signupRows[0]?.fromReferral ?? 0,
    byDay,
    top: topRows,
  };
}
