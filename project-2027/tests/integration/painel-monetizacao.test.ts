import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { redeemCouponAction, startPremiumTrial } from "@/app/(app)/ajustes/actions";
import { adminCreateCoupon, adminSetEntitlement, adminToggleCoupon, grantPremiumDays, saveReleaseNotes, setUserPlan, toggleFlag } from "@/app/admin/actions";
import { checkIncidents } from "@/lib/admin/incidents";
import { markRunningRelease, publicNews } from "@/lib/admin/releases";
import { db } from "@/lib/db";
import { appReleases, couponRedemptions, coupons, errorLog, featureFlags, incidents, notifications, planEntitlements, subscriptionEvents, users } from "@/lib/db/schema";
import { allFlags, isEnabled, resetFlagCache, setFlag } from "@/lib/flags";
import { expirePremium, monetizationMetrics, planMatrix, planStatus, premiumRedemptionsEnabled, redeemCoupon, startTrial } from "@/lib/monetization";
import { actAs, burst, createUser, form, type TestUser, makeAdmin, unlockFlag } from "./helpers";

vi.mock("web-push", () => ({ setVapidDetails: () => {}, sendNotification: async () => ({ statusCode: 201 }) }));

let admin: TestUser;
let ana: TestUser;
let bia: TestUser;

async function userRow(u: TestUser) {
  const [row] = await db.select().from(users).where(eq(users.id, u.id));
  return row!;
}

beforeAll(async () => {
  admin = await createUser();
  ana = await createUser();
  bia = await createUser();
  await makeAdmin(admin);
});

afterAll(async () => {
  // Banco compartilhado: sem administradores extras, sem a funcionalidade ligada, sem incidentes abertos.
  await db.update(users).set({ role: "user" }).where(eq(users.id, admin.id));
  await db.delete(featureFlags).where(eq(featureFlags.key, "monetizacao"));
  await db.delete(featureFlags).where(eq(featureFlags.key, "premium_resgates"));
  await db.delete(incidents);
  await db.delete(planEntitlements);
});

describe("vitrine: o Premium é só apresentado", () => {
  const refused = async () => {
    actAs(ana);
    expect(await startPremiumTrial()).toEqual({ ok: false, error: "O teste gratuito ainda não está disponível." });
    expect(await redeemCouponAction(form({ code: "VITRINE" }))).toEqual({ ok: false, error: "Cupons ainda não estão disponíveis." });
    // Nada muda na conta, no histórico do plano nem no cupom.
    expect(await userRow(ana)).toMatchObject({ plan: "free", premiumUntil: null, planSource: null });
    expect(await db.$count(subscriptionEvents, eq(subscriptionEvents.userId, ana.id))).toBe(0);
    expect(await db.$count(couponRedemptions, eq(couponRedemptions.userId, ana.id))).toBe(0);
    expect((await db.select().from(coupons).where(eq(coupons.code, "VITRINE")))[0]).toMatchObject({ redemptions: 0, active: true });
  };

  it("visível ou escondida, ninguém inicia teste nem resgata cupom, nem com um cupom válido", async () => {
    actAs(admin);
    expect(await adminCreateCoupon(form({ code: "VITRINE", description: "Somente vitrine", premiumDays: "7" }))).toMatchObject({ ok: true });
    expect(await isEnabled("monetizacao")).toBe(true); // visível por padrão
    await refused();
    actAs(admin);
    expect(await toggleFlag("monetizacao", false)).toMatchObject({ ok: true });
    expect(await isEnabled("monetizacao")).toBe(false);
    await refused();
    actAs(admin);
    expect(await toggleFlag("monetizacao", true)).toMatchObject({ ok: true });
    expect(await isEnabled("monetizacao")).toBe(true);
  });

  it("o painel não consegue liberar a ativação, e um valor guardado no banco é ignorado", async () => {
    actAs(admin);
    for (const value of [true, false]) expect(await toggleFlag("premium_resgates", value)).toMatchObject({ ok: false, error: expect.stringMatching(/travada nesta versão/) });
    expect(await db.$count(featureFlags, eq(featureFlags.key, "premium_resgates"))).toBe(0);

    await setFlag("premium_resgates", true, admin.id);
    resetFlagCache();
    expect((await db.select().from(featureFlags).where(eq(featureFlags.key, "premium_resgates")))[0]).toMatchObject({ enabled: true });
    expect(await isEnabled("premium_resgates")).toBe(false);
    expect(await premiumRedemptionsEnabled()).toBe(false);
    expect((await allFlags()).filter((f) => f.locked)).toEqual([expect.objectContaining({ key: "premium_resgates", enabled: false })]);
    await refused();
  });

  it("a visibilidade é da equipe: uma pessoa comum não muda", async () => {
    actAs(ana);
    await expect(toggleFlag("monetizacao", false)).rejects.toThrow();
    expect(await isEnabled("monetizacao")).toBe(true);
  });
});

describe("monetização sem cobrança: regras guardadas para quando a ativação for liberada", () => {
  let lockAgain = () => {};
  beforeAll(() => {
    lockAgain = unlockFlag("premium_resgates");
  });
  afterAll(() => lockAgain());

  it("cupom: validade, limite de usos e um uso por conta; teste gratuito uma vez", async () => {
    actAs(admin);
    expect(await toggleFlag("monetizacao", true)).toMatchObject({ ok: true });
    expect(await toggleFlag("premium_resgates", true)).toMatchObject({ ok: true });
    expect(await adminCreateCoupon(form({ code: "lancamento30", description: "Lançamento", premiumDays: "30", maxRedemptions: "1" }))).toMatchObject({ ok: true });
    expect(await adminCreateCoupon(form({ code: "LANCAMENTO30", description: "Repetido", premiumDays: "10" }))).toMatchObject({ ok: false });

    actAs(ana);
    const used = await redeemCouponAction(form({ code: " Lancamento30 " }));
    expect(used).toMatchObject({ ok: true });
    const a = await userRow(ana);
    expect(a).toMatchObject({ plan: "premium", planSource: "cupom" });
    expect(a.premiumUntil!.getTime() - Date.now()).toBeGreaterThan(29 * 86_400_000);
    expect(await redeemCouponAction(form({ code: "LANCAMENTO30" }))).toMatchObject({ ok: false, error: "Você já usou este cupom." });

    actAs(bia);
    expect(await redeemCouponAction(form({ code: "LANCAMENTO30" }))).toMatchObject({ ok: false, error: "Este cupom já atingiu o limite de usos." });
    expect(await redeemCouponAction(form({ code: "NAOEXISTE" }))).toMatchObject({ ok: false });
    expect(await startPremiumTrial()).toMatchObject({ ok: true });
    expect(await startPremiumTrial()).toMatchObject({ ok: false, error: "O teste gratuito já foi usado nesta conta." });
    expect((await planStatus(bia.id)).trialUsed).toBe(true);

    // Cupom encerrado pela equipe deixa de valer.
    actAs(admin);
    await adminCreateCoupon(form({ code: "ENCERRADO", description: "Teste", premiumDays: "5" }));
    const [c] = await db.select().from(coupons).where(eq(coupons.code, "ENCERRADO"));
    expect(await adminToggleCoupon(c!.id, false)).toMatchObject({ ok: true });
    actAs(ana);
    expect(await redeemCouponAction(form({ code: "ENCERRADO" }))).toMatchObject({ ok: false, error: "Cupom inválido ou encerrado." });
  });

  it("pedidos simultâneos não rendem mais de um teste gratuito nem passam do limite do cupom", async () => {
    const [caio, duda] = [await createUser(), await createUser()];
    const trials = await burst(12, () => startTrial(caio.id));
    expect(trials.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.$count(subscriptionEvents, and(eq(subscriptionEvents.userId, caio.id), eq(subscriptionEvents.event, "teste_iniciado")))).toBe(1);
    actAs(admin);
    expect(await adminCreateCoupon(form({ code: "UMAVAGA", description: "Rajada", premiumDays: "5", maxRedemptions: "1" }))).toMatchObject({ ok: true });
    const redeemed = await burst(12, (i) => redeemCoupon((i % 2 ? caio : duda).id, "UMAVAGA"));
    expect(redeemed.filter((r) => r.ok)).toHaveLength(1);
  });

  it("benefício com prazo vence sozinho e volta para o Free; o histórico fica registrado", async () => {
    actAs(admin);
    expect(await grantPremiumDays(form({ id: bia.id, days: "3" }))).toMatchObject({ ok: true });
    await db.update(users).set({ premiumUntil: new Date(Date.now() - 60_000) }).where(eq(users.id, bia.id));
    expect(await expirePremium()).toBeGreaterThanOrEqual(1);
    expect(await userRow(bia)).toMatchObject({ plan: "free", premiumUntil: null, planSource: null });
    const events = (await db.select().from(subscriptionEvents).where(eq(subscriptionEvents.userId, bia.id))).map((e) => e.event);
    expect(events).toEqual(expect.arrayContaining(["teste_iniciado", "premium_concedido", "premium_expirado"]));
    // Premium sem prazo pela equipe não vence.
    expect(await setUserPlan(ana.id, "premium")).toMatchObject({ ok: true });
    expect((await userRow(ana)).premiumUntil).toBeNull();
    await expirePremium();
    expect((await userRow(ana)).plan).toBe("premium");
    // As contas destes testes são de teste: ficam fora das métricas.
    const metrics = await monetizationMetrics();
    expect(metrics.trialsStarted30).toBe(0);
  });

  it("o que cada plano inclui: ajustável, mas as funções gratuitas de hoje nunca saem do Free", async () => {
    actAs(admin);
    expect(await adminSetEntitlement("free", "treinos_basicos", false)).toMatchObject({ ok: false });
    expect(await adminSetEntitlement("free", "relatorios_completos", true)).toMatchObject({ ok: true });
    expect((await planMatrix()).free.has("relatorios_completos")).toBe(true);
    expect((await planMatrix()).free.has("treinos_basicos")).toBe(true);
    expect(await adminSetEntitlement("free", "inexistente", true)).toMatchObject({ ok: false });
    // Pessoa comum não usa as ações da equipe.
    actAs(ana);
    await expect(adminSetEntitlement("premium", "ia_avancada", false)).rejects.toThrow();
    await expect(adminCreateCoupon(form({ code: "HACKER", description: "x", premiumDays: "365" }))).rejects.toThrow();
    await expect(grantPremiumDays(form({ id: ana.id, days: "365" }))).rejects.toThrow();
  });
});

describe("painel: incidentes e versões", () => {
  it("muitos erros abrem um incidente (uma vez), avisam os administradores e fecham sozinhos", async () => {
    await db.delete(incidents);
    await db.insert(errorLog).values(Array.from({ length: 12 }, (_, i) => ({ source: "teste", message: `erro de teste ${i}` })));
    expect((await checkIncidents()).opened).toBeGreaterThanOrEqual(1);
    const open = await db.select().from(incidents).where(and(eq(incidents.kind, "erros"), isNull(incidents.resolvedAt)));
    expect(open).toHaveLength(1);
    const alert = await db.select().from(notifications).where(and(eq(notifications.userId, admin.id), eq(notifications.dedupeKey, `incidente:${open[0]!.id}`)));
    expect(alert).toHaveLength(1);
    // Rodar de novo não duplica o incidente.
    await checkIncidents();
    expect(await db.select().from(incidents).where(and(eq(incidents.kind, "erros"), isNull(incidents.resolvedAt)))).toHaveLength(1);
    await db.delete(errorLog).where(eq(errorLog.source, "teste"));
    expect((await checkIncidents()).resolved).toBeGreaterThanOrEqual(1);
    // O lembrete de cópias de segurança só fecha quando elas existem (ver copias.test.ts).
    expect((await db.select().from(incidents).where(isNull(incidents.resolvedAt))).filter((i) => i.kind !== "copias")).toEqual([]);
  });

  it("versão registrada no build: marcada no ar e com novidades visíveis só depois de escritas", async () => {
    const sha = "abc1234def5678abc1234def5678abc1234def56";
    await db.insert(appReleases).values({ commitSha: sha, version: sha.slice(0, 7), title: "PROJECT 2027: teste de versão", environment: "production" }).onConflictDoNothing();
    process.env.VERCEL_GIT_COMMIT_SHA = sha;
    await markRunningRelease();
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    const [r] = await db.select().from(appReleases).where(eq(appReleases.commitSha, sha));
    expect(r!.liveAt).not.toBeNull();
    expect((await publicNews()).some((n) => n.version === "abc1234")).toBe(false);
    actAs(admin);
    expect(await saveReleaseNotes(form({ id: r!.id, notes: "Agora a central de notificações guarda tudo por 90 dias." }))).toMatchObject({ ok: true });
    expect((await publicNews()).some((n) => n.version === "abc1234")).toBe(true);
    actAs(ana);
    await expect(saveReleaseNotes(form({ id: r!.id, notes: "invasão" }))).rejects.toThrow();
  });
});
