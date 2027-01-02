import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dismissAnnouncement } from "@/app/(app)/announcement-actions";
import { updateBasics } from "@/app/(app)/ajustes/actions";
import { loginAction, registerAction } from "@/app/(auth)/actions";
import {
  claimFirstAdmin,
  createAnnouncement,
  deleteUserAccount,
  endAnnouncement,
  revokeUserSessions,
  setUserPlan,
  setUserRole,
  setUserSuspended,
  toggleFlag,
} from "@/app/admin/actions";
import { POST as assistantPost } from "@/app/api/assistant/route";
import { recordActivity, trackFeature } from "@/lib/activity";
import { confirmMfaSetupAction } from "@/app/admin/mfa-actions";
import { logAdminView, REFUSED_ACCESS } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";
import { checkIncidents } from "@/lib/admin/incidents";
import { startTotpSetup } from "@/lib/admin/mfa";
import { totpAt, totpStep } from "@/lib/auth/totp";
import { activeByDay, overview, retentionCohorts, signupsByDay, topFeatures } from "@/lib/admin/metrics";
import { quotas } from "@/lib/admin/consumption";
import { apiUsageSummary, costEstimate, dbStats, servicesStatus } from "@/lib/admin/system";
import { activeAnnouncementsFor } from "@/lib/announcements";
import { getSession } from "@/lib/auth/session";
import { runCronJob } from "@/lib/cron-lock";
import { db } from "@/lib/db";
import { adminAuditLog, announcements, cronRuns, errorLog, incidents, sessions, users } from "@/lib/db/schema";
import { logError } from "@/lib/errors";
import { resetFlagCache } from "@/lib/flags";
import { recordApiUsage } from "@/lib/usage";
import { actAs, createUser, expectRedirect, form, freshIp, signOut, signupForm, type TestUser } from "./helpers";
import { request } from "./request";

const TOKEN = "token-de-ativacao-do-admin-0123456789abcdef";
let admin: TestUser;
let person: TestUser;

/** notFound() do Next lança um erro com digest NEXT_HTTP_ERROR_FALLBACK;404. */
async function expectNotFound(run: Promise<unknown>) {
  try {
    await run;
  } catch (error) {
    expect(String((error as { digest?: string }).digest ?? "")).toContain("404");
    return;
  }
  throw new Error("Esperava 404 (área restrita a administradores)");
}

beforeAll(async () => {
  process.env.ADMIN_SETUP_TOKEN = TOKEN;
  admin = await createUser();
  person = await createUser();
});
afterAll(() => {
  delete process.env.ADMIN_SETUP_TOKEN;
});

describe("permissões administrativas", () => {
  it("usuário comum não acessa o painel nem as ações (404) e não consegue se promover", async () => {
    actAs(person);
    await expectNotFound(requireAdmin());
    await expectNotFound(setUserRole(person.id, "admin"));
    await expectNotFound(setUserPlan(person.id, "premium"));
    await expectNotFound(toggleFlag("assistente", false));
    // Campos extras no formulário de perfil são ignorados (não existe "role" nem "plan" ali).
    await updateBasics(form({ name: "Pessoa Teste", timezone: "America/Sao_Paulo", role: "admin", plan: "premium" }));
    const [row] = await db.select({ role: users.role, plan: users.plan }).from(users).where(eq(users.id, person.id));
    expect(row).toEqual({ role: "user", plan: "free" });
  });

  it("a tentativa recusada fica registrada com a conta de quem tentou, uma vez por hora", async () => {
    const curious = await createUser();
    const attempts = () => db.select().from(adminAuditLog).where(and(eq(adminAuditLog.action, REFUSED_ACCESS), eq(adminAuditLog.targetUserId, curious.id)));
    actAs(curious);
    // Várias ao mesmo tempo, como a página e a moldura do painel fazem, e depois em sequência.
    await Promise.all(Array.from({ length: 12 }, () => expectNotFound(requireAdmin())));
    for (let i = 0; i < 3; i++) await expectNotFound(requireAdmin());
    expect(await attempts()).toMatchObject([{ adminId: null, adminEmail: null }]);
    await db.update(adminAuditLog).set({ createdAt: new Date(Date.now() - 61 * 60_000) }).where(eq(adminAuditLog.targetUserId, curious.id));
    await expectNotFound(requireAdmin());
    expect(await attempts()).toHaveLength(2);
    // Sem sessão não há conta a registrar.
    signOut();
    const before = (await db.select({ id: adminAuditLog.id }).from(adminAuditLog)).length;
    await expectRedirect(requireAdmin(), "/entrar?next=/admin");
    expect((await db.select({ id: adminAuditLog.id }).from(adminAuditLog)).length).toBe(before);
  });

  it("ativação inicial: exige o token do servidor e só vale enquanto não há administrador", async () => {
    actAs(admin);
    expect(await claimFirstAdmin(form({ token: "errado" }))).toMatchObject({ ok: false, error: "Token incorreto." });
    await expectRedirect(claimFirstAdmin(form({ token: TOKEN })), "/admin");
    // O painel exige a verificação em duas etapas: primeiro a configuração com o app autenticador.
    await expectRedirect(requireAdmin(), "/admin/seguranca");
    const secret = await startTotpSetup(admin.id);
    const setup = await confirmMfaSetupAction(form({ code: totpAt(secret, totpStep(Date.now())) }));
    expect(setup).toMatchObject({ ok: true, data: { recoveryCodes: expect.any(Array) } });
    expect((await requireAdmin()).id).toBe(admin.id);
    actAs(person);
    expect(await claimFirstAdmin(form({ token: TOKEN }))).toMatchObject({ ok: false, error: expect.stringMatching(/Já existe um administrador/) });
    const [log] = await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "ativou_primeiro_admin"));
    expect(log?.adminId).toBe(admin.id);
  });

  it("consultas a dados de pessoas: quem viu, o quê e de quem, uma vez por hora", async () => {
    actAs(admin);
    const viewer = await requireAdmin();
    const views = () => db.select().from(adminAuditLog).where(and(eq(adminAuditLog.adminId, admin.id), inArray(adminAuditLog.action, ["viu_conta", "viu_contas"])));
    for (let i = 0; i < 3; i++) await logAdminView(viewer, "viu_conta", person.id);
    await logAdminView(viewer, "viu_conta", admin.id);
    await Promise.all(Array.from({ length: 8 }, () => logAdminView(viewer, "viu_contas")));
    const rows = await views();
    expect(rows.map((r) => `${r.action} ${r.targetUserId ?? "-"}`).sort()).toEqual([`viu_conta ${admin.id}`, `viu_conta ${person.id}`, "viu_contas -"].sort());
    expect(rows.every((r) => r.adminEmail === viewer.email)).toBe(true);
  });

  it("várias tentativas de entrar no painel abrem um incidente", async () => {
    await db.delete(incidents).where(eq(incidents.kind, "painel"));
    for (let i = 0; i < 3; i++) {
      actAs(await createUser());
      await expectNotFound(requireAdmin());
    }
    await checkIncidents();
    const [open] = await db.select().from(incidents).where(and(eq(incidents.kind, "painel"), isNull(incidents.resolvedAt)));
    expect(open?.detail).toMatch(/todas recusadas: \d+ de contas sem permissão/);
    await db.delete(adminAuditLog).where(eq(adminAuditLog.action, REFUSED_ACCESS));
    await checkIncidents();
    expect(await db.select().from(incidents).where(and(eq(incidents.kind, "painel"), isNull(incidents.resolvedAt)))).toEqual([]);
  });

  it("suspender encerra as sessões e bloqueia o login; reativar devolve o acesso", async () => {
    actAs(admin);
    expect(await setUserSuspended(admin.id, true)).toMatchObject({ ok: false });
    expect(await setUserSuspended(person.id, true)).toMatchObject({ ok: true });
    expect(await db.select().from(sessions).where(eq(sessions.userId, person.id))).toHaveLength(0);
    actAs(person);
    expect(await getSession()).toBeNull();
    signOut();
    request.ip = freshIp();
    expect(await loginAction(form({ email: person.email, password: person.password }))).toMatchObject({ ok: false, error: expect.stringMatching(/suspensa/) });
    actAs(admin);
    expect(await setUserSuspended(person.id, false)).toMatchObject({ ok: true });
    signOut();
    await expectRedirect(loginAction(form({ email: person.email, password: person.password })), "/hoje");
    person = { ...person, token: request.cookies.get("p27_session")! };
  });

  it("plano e papel: só um admin altera; ninguém altera o próprio papel; tudo vai para a auditoria", async () => {
    actAs(admin);
    expect(await setUserPlan(person.id, "premium")).toMatchObject({ ok: true });
    expect(await setUserPlan(person.id, "ouro")).toMatchObject({ ok: false });
    expect(await setUserRole(admin.id, "user")).toMatchObject({ ok: false, error: expect.stringMatching(/próprio papel/) });
    expect(await setUserRole(person.id, "admin")).toMatchObject({ ok: true });
    expect(await setUserRole(person.id, "user")).toMatchObject({ ok: true });
    expect(await revokeUserSessions(person.id)).toMatchObject({ ok: true });
    const actions = (await db.select().from(adminAuditLog).where(eq(adminAuditLog.targetUserId, person.id)).orderBy(desc(adminAuditLog.id))).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["alterou_plano", "concedeu_admin", "retirou_admin", "encerrou_sessoes", "suspendeu_conta", "reativou_conta"]));
  });

  it("excluir conta pelo painel exige digitar o e-mail e não vale para administradores", async () => {
    const victim = await createUser();
    actAs(admin);
    expect(await deleteUserAccount(form({ id: victim.id, confirm: "outro@example.com" }))).toMatchObject({ ok: false });
    expect(await deleteUserAccount(form({ id: admin.id, confirm: admin.email }))).toMatchObject({ ok: false });
    await expectRedirect(deleteUserAccount(form({ id: victim.id, confirm: victim.email })), "/admin/usuarios?excluida=1");
    expect(await db.select().from(users).where(eq(users.id, victim.id))).toHaveLength(0);
    const [log] = await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "excluiu_conta"));
    expect(log?.targetUserId).toBe(victim.id);
    expect(JSON.stringify(log?.details)).not.toContain(victim.email);
  });
});

describe("comunicados", () => {
  it("aparecem para o público certo, podem ser dispensados e encerrados", async () => {
    actAs(admin);
    expect(await createAnnouncement(form({ title: "Novidade", body: "Plano da semana mais rápido.", audience: "todos", level: "info", days: "7" }))).toMatchObject({ ok: true });
    expect(await createAnnouncement(form({ title: "Só Premium", body: "Mensagem para Premium.", audience: "premium", level: "importante", days: "3" }))).toMatchObject({ ok: true });
    const free = await createUser();
    const forFree = await activeAnnouncementsFor(free.id, "free");
    expect(forFree.map((a) => a.title)).toContain("Novidade");
    expect(forFree.map((a) => a.title)).not.toContain("Só Premium");
    expect((await activeAnnouncementsFor(person.id, "premium")).map((a) => a.title)).toEqual(expect.arrayContaining(["Novidade", "Só Premium"]));

    actAs(free);
    const target = forFree.find((a) => a.title === "Novidade")!;
    expect(await dismissAnnouncement(target.id)).toMatchObject({ ok: true });
    expect((await activeAnnouncementsFor(free.id, "free")).map((a) => a.title)).not.toContain("Novidade");

    actAs(admin);
    const [premiumOnly] = await db.select().from(announcements).where(eq(announcements.title, "Só Premium"));
    expect(await endAnnouncement(premiumOnly!.id)).toMatchObject({ ok: true });
    expect((await activeAnnouncementsFor(person.id, "premium")).map((a) => a.title)).not.toContain("Só Premium");
  });
});

describe("feature flags", () => {
  it("desligar o assistente e os cadastros vale na hora", async () => {
    const someone = await createUser();
    actAs(admin);
    expect(await toggleFlag("assistente", false)).toMatchObject({ ok: true });
    expect(await toggleFlag("cadastro", false)).toMatchObject({ ok: true });
    resetFlagCache();
    actAs(someone);
    const res = await assistantPost(new Request("http://localhost/api/assistant", { method: "POST", body: JSON.stringify({ message: "oi" }), headers: { "content-type": "application/json" } }));
    expect(res.status).toBe(503);
    signOut();
    request.ip = freshIp();
    expect(await registerAction(signupForm())).toMatchObject({ ok: false, error: expect.stringMatching(/fechados/) });
    actAs(admin);
    await toggleFlag("assistente", true);
    await toggleFlag("cadastro", true);
    resetFlagCache();
  });
});

describe("métricas, sistema e operação", () => {
  it("atividade diária, uso de funções, crescimento e retenção (só agregados)", async () => {
    // E-mails @example.com marcam contas de teste, que ficam fora das métricas: aqui três contas
    // passam a contar como reais para conferir os números (contas-teste.test.ts confere o filtro).
    const third = await createUser();
    await db.update(users).set({ isTest: false }).where(inArray(users.id, [admin.id, person.id, third.id]));
    await recordActivity(person.id);
    await recordActivity(person.id); // repetido no mesmo dia não duplica
    await recordActivity(admin.id);
    await trackFeature(person.id, "agua");
    await trackFeature(person.id, "agua");
    await trackFeature(admin.id, "plano_semana");
    const o = await overview();
    expect(o.totalUsers).toBeGreaterThanOrEqual(3);
    expect(o.dau).toBeGreaterThanOrEqual(2);
    expect(o.activeNow).toBeGreaterThanOrEqual(1);
    expect(o.admins).toBe(1);
    const features = await topFeatures(30);
    expect(features.find((f) => f.feature === "agua")).toMatchObject({ uses: 2, people: 1 });
    expect((await signupsByDay(30)).at(-1)!.value).toBeGreaterThanOrEqual(3);
    expect((await activeByDay(7)).at(-1)!.value).toBeGreaterThanOrEqual(2);
    const cohorts = await retentionCohorts(6, 4);
    expect(cohorts).toHaveLength(6);
    expect(cohorts.at(-1)!.size).toBeGreaterThanOrEqual(3);
  });

  it("consumo de APIs, banco, custos e status dos serviços", async () => {
    await recordApiUsage("ia", "requisicoes", 3);
    await recordApiUsage("ia", "requisicoes", 2);
    expect((await apiUsageSummary()).find((u) => u.service === "ia" && u.metric === "requisicoes")).toMatchObject({ today: 5, last30: 5 });
    const stats = await dbStats();
    expect(stats.sizeBytes).toBeGreaterThan(0);
    expect(stats.tables.length).toBeGreaterThan(0);
    const services = await servicesStatus();
    expect(services.find((s) => s.key === "banco")?.state).toBe("ok");
    expect(services.find((s) => s.key === "email")?.state).toBe("desligado");
    const list = await quotas();
    expect(list.map((q) => q.key)).toEqual(["chamadas", "processador", "memoria", "banco_horas", "banco_transferencia", "banco_espaco"]);
    expect(list.every((q) => q.share >= 0 && q.share < 0.5 && q.endsAt === null)).toBe(true);
    expect((await costEstimate(list)).every((c) => c.monthly.startsWith("R$ 0"))).toBe(true);
  });

  it("tarefa agendada não roda em dobro ao mesmo tempo e fica registrada", async () => {
    let calls = 0;
    const slow = () =>
      runCronJob("teste", 30, async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 300));
        return { ok: 1 };
      });
    const [a, b] = await Promise.all([slow(), slow()]);
    expect([a.ran, b.ran].sort()).toEqual([false, true]);
    expect(calls).toBe(1);
    expect((await slow()).ran).toBe(true); // depois de terminar, pode rodar de novo
    const runs = await db.select().from(cronRuns).where(eq(cronRuns.job, "teste"));
    expect(runs.map((r) => r.status).sort()).toEqual(["ignorada", "ok", "ok"]);
  });

  it("log de erros não guarda e-mails", async () => {
    await logError("teste", new Error("Falha ao enviar para alguem@gmail.com"), "/rota?token=segredo");
    const [row] = await db.select().from(errorLog).where(eq(errorLog.source, "teste"));
    expect(row?.message).toBe("Falha ao enviar para [e-mail]");
    expect(row?.path).toBe("/rota");
  });
});
