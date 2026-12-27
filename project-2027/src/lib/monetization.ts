import "server-only";
import { familyGate } from "@/lib/family/service";
import { and, count, desc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { oneAtATime } from "@/lib/auth/rate-limit";
import { db, type Db } from "@/lib/db";
import { couponRedemptions, coupons, planEntitlements, subscriptionEvents, users } from "@/lib/db/schema";
import { isEnabled } from "@/lib/flags";
import { PLANS, type Entitlement, type PlanKey } from "@/lib/plans";

/**
 * Estrutura de monetização SEM cobrança: planos com prazo (teste gratuito, cupom, benefício da
 * equipe), cupons de dias de Premium, o que cada plano inclui e as métricas de conversão. Nenhum
 * meio de pagamento é usado e nenhuma função do Free é bloqueada (ver PREMIUM_ENFORCED em plans.ts).
 * Hoje o Premium é só uma vitrine: o teste gratuito e os cupons estão travados em `flags.ts` (premium_resgates)
 * e o servidor recusa os dois, com a vitrine visível ou não.
 */

const DAY_MS = 86_400_000;
export const TRIAL_DAYS = 7;

type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export function normalizeCouponCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  return code.length >= 4 && code.length <= 24 ? code : null;
}

/** Dá Premium (com ou sem prazo) e registra no histórico. Um prazo mais longo nunca é encurtado. */
export async function grantPremium(userId: string, opts: { days: number | null; source: "equipe" | "teste" | "cupom"; actorId?: string | null; couponId?: string | null; event: string }, now = new Date(), executor: Pick<Db, "select" | "update" | "insert"> = db): Promise<Date | null> {
  const [current] = await executor.select({ plan: users.plan, premiumUntil: users.premiumUntil }).from(users).where(eq(users.id, userId)).limit(1);
  if (!current) return null;
  let until: Date | null = opts.days === null ? null : new Date(now.getTime() + opts.days * DAY_MS);
  // Premium sem prazo continua sem prazo; com prazo, fica o mais distante.
  if (current.plan === "premium" && current.premiumUntil === null && opts.source !== "equipe") until = null;
  else if (until && current.plan === "premium" && current.premiumUntil && current.premiumUntil > until) until = current.premiumUntil;
  await executor.update(users).set({ plan: "premium", premiumUntil: until, planSource: opts.source }).where(eq(users.id, userId));
  await executor.insert(subscriptionEvents).values({ userId, event: opts.event, plan: "premium", premiumUntil: until, couponId: opts.couponId ?? null, actorId: opts.actorId ?? null, createdAt: now });
  return until;
}

export async function revokePremium(userId: string, actorId: string | null, now = new Date()): Promise<void> {
  await db.update(users).set({ plan: "free", premiumUntil: null, planSource: null }).where(eq(users.id, userId));
  await db.insert(subscriptionEvents).values({ userId, event: "premium_removido", plan: "free", actorId, createdAt: now });
}

/** A vitrine visível não autoriza mudança de plano. Teste e cupom exigem também a opção própria, travada nesta versão. */
export async function premiumRedemptionsEnabled(): Promise<boolean> {
  const [visible, activations] = await Promise.all([isEnabled("monetizacao"), isEnabled("premium_resgates")]);
  return visible && activations;
}

/** Teste gratuito do Premium: uma vez por conta, só com a ativação liberada. */
export async function startTrial(userId: string, now = new Date()): Promise<Result<{ until: Date }>> {
  if (!(await premiumRedemptionsEnabled())) return fail("O teste gratuito ainda não está disponível.");
  // Menores: compras e benefícios pagos só com a autorização do responsável.
  const allowed = await familyGate(userId, "compras");
  if (!allowed.ok) return fail(allowed.error);
  return oneAtATime([`teste-premium:${userId}`], async (tx) => {
    const [used] = await tx.select({ n: count() }).from(subscriptionEvents).where(and(eq(subscriptionEvents.userId, userId), eq(subscriptionEvents.event, "teste_iniciado")));
    if ((used?.n ?? 0) > 0) return fail("O teste gratuito já foi usado nesta conta.");
    const until = await grantPremium(userId, { days: TRIAL_DAYS, source: "teste", event: "teste_iniciado" }, now, tx);
    return until ? { ok: true as const, data: { until } } : fail("Conta não encontrada.");
  });
}

/** Resgate de cupom (dias de Premium): validade, limite de usos e um uso por conta. */
export async function redeemCoupon(userId: string, rawCode: unknown, now = new Date()): Promise<Result<{ until: Date | null; days: number }>> {
  if (!(await premiumRedemptionsEnabled())) return fail("Cupons ainda não estão disponíveis.");
  const allowed = await familyGate(userId, "compras");
  if (!allowed.ok) return fail(allowed.error);
  const code = normalizeCouponCode(rawCode);
  if (!code) return fail("Cupom inválido.");
  const [coupon] = await db.select().from(coupons).where(eq(coupons.code, code)).limit(1);
  if (!coupon || !coupon.active) return fail("Cupom inválido ou encerrado.");
  if (coupon.expiresAt && coupon.expiresAt <= now) return fail("Este cupom expirou.");
  const [mine] = await db.select({ n: count() }).from(couponRedemptions).where(and(eq(couponRedemptions.couponId, coupon.id), eq(couponRedemptions.userId, userId)));
  if ((mine?.n ?? 0) > 0) return fail("Você já usou este cupom.");
  if (coupon.maxRedemptions !== null && coupon.redemptions >= coupon.maxRedemptions) return fail("Este cupom já atingiu o limite de usos.");
  const inserted = await db.insert(couponRedemptions).values({ couponId: coupon.id, userId, redeemedAt: now }).onConflictDoNothing().returning({ userId: couponRedemptions.userId });
  if (inserted.length === 0) return fail("Você já usou este cupom.");
  // Conta o uso só se ainda houver vaga (evita passar do limite com dois resgates ao mesmo tempo).
  const counted = await db
    .update(coupons)
    .set({ redemptions: sql`${coupons.redemptions} + 1` })
    .where(and(eq(coupons.id, coupon.id), sql`(${coupons.maxRedemptions} is null or ${coupons.redemptions} < ${coupons.maxRedemptions})`))
    .returning({ id: coupons.id });
  if (counted.length === 0) {
    await db.delete(couponRedemptions).where(and(eq(couponRedemptions.couponId, coupon.id), eq(couponRedemptions.userId, userId)));
    return fail("Este cupom já atingiu o limite de usos.");
  }
  const until = await grantPremium(userId, { days: coupon.premiumDays, source: "cupom", couponId: coupon.id, event: "cupom_resgatado" }, now);
  return { ok: true, data: { until, days: coupon.premiumDays } };
}

/** Rotina diária: Premium com prazo vencido volta para o Free (sem perder nenhum dado). */
export async function expirePremium(now = new Date()): Promise<number> {
  const due = await db
    .update(users)
    .set({ plan: "free", premiumUntil: null, planSource: null })
    .where(and(eq(users.plan, "premium"), isNotNull(users.premiumUntil), lt(users.premiumUntil, now)))
    .returning({ id: users.id });
  if (due.length) await db.insert(subscriptionEvents).values(due.map((u) => ({ userId: u.id, event: "premium_expirado", plan: "free", createdAt: now })));
  return due.length;
}

export async function createCoupon(input: { code: string; description: string; premiumDays: number; maxRedemptions: number | null; expiresAt: Date | null; createdBy: string }): Promise<Result<{ id: string }>> {
  const code = normalizeCouponCode(input.code);
  if (!code) return fail("Código inválido: use de 4 a 24 letras, números ou hífen.");
  const [row] = await db
    .insert(coupons)
    .values({ code, description: input.description, premiumDays: input.premiumDays, maxRedemptions: input.maxRedemptions, expiresAt: input.expiresAt, createdBy: input.createdBy })
    .onConflictDoNothing({ target: coupons.code })
    .returning({ id: coupons.id });
  return row ? { ok: true, data: { id: row.id } } : fail("Já existe um cupom com este código.");
}

export async function setCouponActive(id: string, active: boolean): Promise<boolean> {
  const rows = await db.update(coupons).set({ active }).where(eq(coupons.id, id)).returning({ id: coupons.id });
  return rows.length > 0;
}

export async function listCoupons() {
  return db.select().from(coupons).orderBy(desc(coupons.createdAt)).limit(50);
}

/* ------------------------- O que cada plano inclui ------------------------- */

/** As funções do Free de hoje nunca saem dele (regra do projeto). */
export function isLockedFree(plan: PlanKey, entitlement: Entitlement): boolean {
  return plan === "free" && PLANS.free.entitlements.includes(entitlement);
}

/** Matriz de funcionalidades por plano: o padrão do código com os ajustes da equipe por cima. */
export async function planMatrix(): Promise<Record<PlanKey, Set<Entitlement>>> {
  const rows = await db.select().from(planEntitlements);
  const out = { free: new Set(PLANS.free.entitlements), premium: new Set(PLANS.premium.entitlements) } as Record<PlanKey, Set<Entitlement>>;
  for (const r of rows) {
    const plan = r.plan as PlanKey;
    if (!(plan in out)) continue;
    if (isLockedFree(plan, r.entitlement as Entitlement)) continue;
    if (r.enabled) out[plan].add(r.entitlement as Entitlement);
    else out[plan].delete(r.entitlement as Entitlement);
  }
  return out;
}

export async function setPlanEntitlement(plan: PlanKey, entitlement: Entitlement, enabled: boolean, actorId: string): Promise<Result> {
  if (isLockedFree(plan, entitlement) && !enabled) return fail("As funções gratuitas de hoje continuam no plano Free.");
  await db
    .insert(planEntitlements)
    .values({ plan, entitlement, enabled, updatedBy: actorId })
    .onConflictDoUpdate({ target: [planEntitlements.plan, planEntitlements.entitlement], set: { enabled, updatedBy: actorId, updatedAt: new Date() } });
  return { ok: true, data: undefined };
}

/* --------------------------------- Métricas -------------------------------- */

export type MonetizationMetrics = {
  premiumActive: number;
  bySource: Record<string, number>;
  trialsStarted30: number;
  couponsRedeemed30: number;
  grantedByTeam30: number;
  expired30: number;
  /** Pessoas que passaram pelo teste e continuam Premium depois do prazo (hoje, sem cobrança, só por benefício). */
  trialToPremium: number;
};

/** Métricas de conversão só com contas reais (contas de teste ficam fora). */
export async function monetizationMetrics(now = new Date()): Promise<MonetizationMetrics> {
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const real = eq(users.isTest, false);
  const [sources, events, trialToPremium] = await Promise.all([
    db.select({ source: users.planSource, n: count() }).from(users).where(and(real, eq(users.plan, "premium"))).groupBy(users.planSource),
    db
      .select({ event: subscriptionEvents.event, n: count() })
      .from(subscriptionEvents)
      .innerJoin(users, eq(users.id, subscriptionEvents.userId))
      .where(and(real, gte(subscriptionEvents.createdAt, since)))
      .groupBy(subscriptionEvents.event),
    db.execute<{ n: number }>(sql`
      select count(distinct e.user_id)::int as n from subscription_events e
      join users u on u.id = e.user_id
      where e.event = 'teste_iniciado' and u.is_test = false and u.plan = 'premium' and u.plan_source <> 'teste'
    `),
  ]);
  const by = Object.fromEntries(events.map((e) => [e.event, e.n])) as Record<string, number>;
  return {
    premiumActive: sources.reduce((a, s) => a + s.n, 0),
    bySource: Object.fromEntries(sources.map((s) => [s.source ?? "equipe", s.n])),
    trialsStarted30: by.teste_iniciado ?? 0,
    couponsRedeemed30: by.cupom_resgatado ?? 0,
    grantedByTeam30: by.premium_concedido ?? 0,
    expired30: by.premium_expirado ?? 0,
    trialToPremium: Number(trialToPremium.rows[0]?.n ?? 0),
  };
}

/** Situação do plano da pessoa (para os ajustes, quando a funcionalidade estiver ligada). */
export async function planStatus(userId: string) {
  const [u] = await db.select({ plan: users.plan, premiumUntil: users.premiumUntil, planSource: users.planSource }).from(users).where(eq(users.id, userId)).limit(1);
  const [trial] = await db.select({ n: count() }).from(subscriptionEvents).where(and(eq(subscriptionEvents.userId, userId), eq(subscriptionEvents.event, "teste_iniciado")));
  return { plan: (u?.plan ?? "free") as PlanKey, premiumUntil: u?.premiumUntil ?? null, source: u?.planSource ?? null, trialUsed: (trial?.n ?? 0) > 0 };
}
