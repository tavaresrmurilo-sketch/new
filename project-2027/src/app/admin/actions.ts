"use server";

import { and, eq, inArray, max, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, fail, parse, type ActionResult } from "@/lib/actions";
import { logAdminAction } from "@/lib/admin/audit";
import { adminCount, requireAdmin } from "@/lib/admin/auth";
import { createActivationCode, markSessionVerified, revokeAllVerification, serverTokenConfigured, serverTokenMatches } from "@/lib/admin/mfa";
import { sendFailureMessage, sendTestEmail, sendVerification } from "@/lib/auth/account-email";
import { EMAIL_FAILURE_HELP } from "@/lib/email/errors";
import { checkEmailProvider, providerCheckProblems } from "@/lib/email/provider-status";
import { maskEmail } from "@/lib/auth/pending-email";
import { startAttempt, takeSlot } from "@/lib/auth/rate-limit";
import { endAllSessions, getSession, renewSessionToken } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { announcements, profiles, pushSubscriptions, users } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { dropDeletionRequestsBy } from "@/lib/family/service";
import { FLAGS, isLockedFlag, setFlag, type FlagKey } from "@/lib/flags";
import { disconnectGoogle } from "@/lib/google";
import { withinTime } from "@/lib/host";
import { safeErrorMessage } from "@/lib/safe-log";
import { runAiDiagnostic, type DiagnosticKind } from "@/lib/ai/diagnostic";
import { setReleaseNotes } from "@/lib/admin/releases";
import { createCoupon, grantPremium, revokePremium, setCouponActive, setPlanEntitlement } from "@/lib/monetization";
import { ENTITLEMENT_LABEL, isPlan, type Entitlement } from "@/lib/plans";
import { openPath } from "@/lib/notification-categories";
import { markPushed, recordAnnouncement } from "@/lib/notifications";
import { forEachLimited } from "@/lib/parallel";
import { recordPushes, sendPush, type PushCount } from "@/lib/push";
import { revalidatePath } from "next/cache";
import { adminReply, adminSetStatus } from "@/lib/support";
import { isSupportStatus, SUPPORT_LIMITS, SUPPORT_STATUS } from "@/lib/support-options";
import { isUuid, zDate, zUuid } from "@/lib/validation";

function refresh() {
  revalidatePath("/admin", "layout");
}

/* ----------------------------- Ativação inicial ----------------------------- */

/**
 * Primeiro administrador: só funciona enquanto não existe nenhum admin e exige o token
 * ADMIN_SETUP_TOKEN, que fica apenas nas variáveis do servidor (Vercel). Depois disso, só um
 * administrador concede o papel a outra pessoa.
 */
export async function claimFirstAdmin(formData: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar?next=/admin/ativar");
  if (!serverTokenConfigured()) return fail("A ativação não está configurada no servidor.");
  if ((await adminCount()) > 0) return fail("Já existe um administrador. Peça a ele para conceder o acesso.");
  const attempt = await startAttempt([{ key: `admin-claim:${session.user.id}`, limit: 5, minutes: 15 }]);
  if (!attempt) return fail("Muitas tentativas. Aguarde 15 minutos.");
  if (!serverTokenMatches(formData.get("token"))) return fail("Token incorreto.");
  await attempt.succeeded();
  await db.update(users).set({ role: "admin" }).where(eq(users.id, session.user.id));
  await logAdminAction({ id: session.user.id, email: session.user.email }, "ativou_primeiro_admin", session.user.id);
  // O token do servidor acabou de provar a identidade: segue para cadastrar a passkey ou o autenticador.
  await markSessionVerified(session.user.id, session.sessionId);
  await renewSessionToken(session.sessionId);
  redirect("/admin");
}

/* ---------------------------------- Contas ---------------------------------- */

const accountPath = (id: unknown) => (typeof id === "string" && isUuid(id) ? `/admin/usuarios/${id}` : "/admin/usuarios");

async function targetUser(id: string) {
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return null;
  const [row] = await db.select({ id: users.id, email: users.email, name: users.name, role: users.role, suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, parsed.data)).limit(1);
  return row ?? null;
}

export async function setUserSuspended(id: string, suspend: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = await targetUser(id);
  if (!target) return fail("Conta não encontrada.");
  if (target.id === admin.id) return fail("Você não pode suspender a própria conta.");
  if (suspend && target.role === "admin") return fail("Retire o papel de administrador antes de suspender esta conta.");
  if (suspend) {
    await db.update(users).set({ suspendedAt: new Date(), suspendedReason: "Suspensa pela administração" }).where(eq(users.id, target.id));
    await endAllSessions(target.id);
    // Se for um responsável, a exclusão que ele pediu para um adolescente não pode seguir sem ninguém para desistir dela.
    await dropDeletionRequestsBy(target.id);
  } else {
    await db.update(users).set({ suspendedAt: null, suspendedReason: null }).where(eq(users.id, target.id));
  }
  await logAdminAction(admin, suspend ? "suspendeu_conta" : "reativou_conta", target.id);
  refresh();
  return done(suspend ? "Conta suspensa e desconectada de todos os aparelhos." : "Conta reativada.");
}

export async function revokeUserSessions(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = await targetUser(id);
  if (!target) return fail("Conta não encontrada.");
  const removed = await endAllSessions(target.id);
  await logAdminAction(admin, "encerrou_sessoes", target.id, { sessoes: removed });
  refresh();
  return done(`${removed} ${removed === 1 ? "sessão encerrada" : "sessões encerradas"}.`);
}

export async function setUserPlan(id: string, plan: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = await targetUser(id);
  if (!target) return fail("Conta não encontrada.");
  if (!isPlan(plan)) return fail("Plano inválido.");
  // Benefício da equipe (sem prazo) ou volta ao Free, com registro no histórico do plano.
  if (plan === "premium") await grantPremium(target.id, { days: null, source: "equipe", actorId: admin.id, event: "premium_concedido" });
  else await revokePremium(target.id, admin.id);
  await logAdminAction(admin, "alterou_plano", target.id, { plano: plan });
  refresh();
  return done(`Plano alterado para ${plan === "premium" ? "Premium" : "Free"} (sem cobrança).`);
}

/** Benefício com prazo: Premium por alguns dias (sem cobrança), registrado no histórico. */
export async function grantPremiumDays(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = parse(z.object({ id: zUuid, days: z.coerce.number().int().min(1, { error: "De 1 a 365 dias." }).max(365, { error: "De 1 a 365 dias." }) }), { id: formData.get("id"), days: formData.get("days") });
  if (!parsed.ok) return fail(parsed.error);
  const target = await targetUser(parsed.data.id);
  if (!target) return fail("Conta não encontrada.");
  const until = await grantPremium(target.id, { days: parsed.data.days, source: "equipe", actorId: admin.id, event: "premium_concedido" });
  await logAdminAction(admin, "concedeu_premium", target.id, { dias: parsed.data.days });
  refresh();
  return done(until ? `Premium até ${until.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} (sem cobrança).` : "Premium sem prazo mantido.");
}

export async function setUserRole(id: string, role: "admin" | "user"): Promise<ActionResult<{ activationCode?: string }>> {
  const admin = await requireAdmin({ recente: true, voltar: accountPath(id) });
  const target = await targetUser(id);
  if (!target) return fail("Conta não encontrada.");
  if (role !== "admin" && role !== "user") return fail("Papel inválido.");
  if (target.id === admin.id) return fail("Você não pode alterar o próprio papel. Peça a outro administrador.");
  if (target.role === role) return fail(role === "admin" ? "Esta conta já é administradora." : "Esta conta não é administradora.");
  if (role === "admin" && target.suspendedAt) return fail("Reative a conta antes de torná-la administradora.");
  await db.update(users).set({ role }).where(eq(users.id, target.id));
  // Sem o papel, nenhuma passkey, chave ou código da conta continua valendo para o painel.
  if (role === "user") await revokeAllVerification(target.id);
  // Com o papel, a pessoa só cadastra o primeiro aparelho com este código, entregue por quem a nomeou:
  // o acesso ao e-mail dela não basta.
  const activationCode = role === "admin" ? await createActivationCode(target.id) : undefined;
  await logAdminAction(admin, role === "admin" ? "concedeu_admin" : "retirou_admin", target.id);
  refresh();
  return done(role === "admin" ? "Agora esta conta é administradora. Entregue o código de ativação à pessoa." : "Papel de administrador retirado.", activationCode ? { activationCode } : undefined);
}

export async function resendUserVerification(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!emailAvailable()) return fail("O envio de e-mails não está configurado.");
  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!target) return fail("Conta não encontrada.");
  if (target.emailVerifiedAt) return done("Este e-mail já está confirmado.");
  const result = await sendVerification({ id: target.id, email: target.email, name: target.name });
  await logAdminAction(admin, "reenviou_confirmacao", target.id);
  if (result.ok) return done("Link de confirmação enviado.");
  if (result.reason === "rate_limited") return fail("Já saíram 3 e-mails para este endereço na última hora. Tente de novo mais tarde.");
  return fail(result.reason === "provider_error" && result.code ? `O provedor recusou o envio: ${EMAIL_FAILURE_HELP[result.code]}` : sendFailureMessage(result));
}

/* ------------------------------- E-mails ------------------------------- */

/** Confere chave, bloqueio de IP, plano e remetente na Brevo, sem enviar nada. */
export async function testEmailConnection(): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!(await takeSlot(`admin-email-check:${admin.id}`, 10, 10))) return fail("Muitas verificações seguidas. Aguarde alguns minutos.");
  const check = await checkEmailProvider();
  const problems = providerCheckProblems(check);
  if (!check.configured) return fail(problems[0] ?? "O envio de e-mails não está configurado.");
  if (check.provider !== "brevo") return done("Provedor Resend configurado. A verificação detalhada está disponível só para a Brevo.");
  if (problems.length > 0) return fail(problems.join(" "));
  const c = check.connection;
  const plan = c?.ok && c.plan ? ` Plano ${c.plan}${c.credits !== null ? `, ${c.credits.toLocaleString("pt-BR")} créditos` : ""}.` : "";
  return done(`Conexão com a Brevo funcionando: chave aceita, IP do servidor liberado e remetente validado.${plan}`);
}

/** Envia um e-mail de teste para o próprio administrador (mesmo caminho dos e-mails do app). */
export async function sendAdminTestEmail(): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!emailAvailable()) return fail("O envio de e-mails não está configurado.");
  const result = await sendTestEmail({ email: admin.email, name: admin.name });
  await logAdminAction(admin, "enviou_email_teste", null, { ok: result.ok });
  refresh();
  if (result.ok) return done(`E-mail de teste aceito pela Brevo e enviado para ${maskEmail(admin.email)}. Confira a caixa de entrada (e o spam).`);
  if (result.reason === "rate_limited") return fail("Já saíram 3 e-mails para o seu endereço na última hora. Tente de novo mais tarde.");
  return fail(result.reason === "provider_error" && result.code ? EMAIL_FAILURE_HELP[result.code] : sendFailureMessage(result));
}

const deleteSchema = z.object({ id: zUuid, confirm: z.string().trim().max(200) });

export async function deleteUserAccount(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin({ recente: true, voltar: accountPath(formData.get("id")) });
  const parsed = parse(deleteSchema, { id: formData.get("id"), confirm: formData.get("confirm") });
  if (!parsed.ok) return fail(parsed.error);
  const target = await targetUser(parsed.data.id);
  if (!target) return fail("Conta não encontrada.");
  if (target.id === admin.id) return fail("Para excluir a própria conta, use Ajustes › Seus dados.");
  if (target.role === "admin") return fail("Retire o papel de administrador antes de excluir esta conta.");
  if (parsed.data.confirm.toLowerCase() !== target.email) return fail("Digite o e-mail da conta para confirmar.");
  // Revoga também no Google (as chaves guardadas aqui somem com a conta).
  await disconnectGoogle(target.id).catch(() => {});
  await dropDeletionRequestsBy(target.id);
  await db.delete(users).where(eq(users.id, target.id));
  await logAdminAction(admin, "excluiu_conta", target.id, { email: maskEmail(target.email) });
  refresh();
  redirect("/admin/usuarios?excluida=1");
}

/* -------------------------------- Comunicados ------------------------------- */

/** Envia o comunicado aos aparelhos destas contas. Uma falha numa conta não para as outras. */
async function pushAnnouncement(a: { id: string; title: string; body: string }, recipients: Array<{ userId: string }>, inbox: Map<string, string>, now: Date): Promise<PushCount> {
  const count: PushCount = { sent: 0, failed: 0 };
  await forEachLimited(recipients, 16, async ({ userId }) => {
    try {
      const notificationId = inbox.get(userId);
      const result = await sendPush(userId, { title: a.title, body: a.body, url: notificationId ? openPath(notificationId) : "/hoje", tag: "comunicado" }, count);
      if (result.sent > 0 && notificationId) await markPushed(notificationId, now);
    } catch (err) {
      console.error("[comunicado] falha para uma conta", safeErrorMessage(err));
    }
  });
  await recordPushes(count);
  await db.update(announcements).set({ pushRecipients: count.sent }).where(eq(announcements.id, a.id));
  return count;
}

const announcementSchema = z.object({
  title: z.string().trim().min(3, { error: "Escreva um título." }).max(80),
  body: z.string().trim().min(5, { error: "Escreva a mensagem." }).max(600),
  audience: z.enum(["todos", "free", "premium"]),
  level: z.enum(["info", "importante"]),
  days: z.coerce.number().int().min(1).max(60),
});

export async function createAnnouncement(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = parse(announcementSchema, {
    title: formData.get("title"),
    body: formData.get("body"),
    audience: formData.get("audience") ?? "todos",
    level: formData.get("level") ?? "info",
    days: formData.get("days") ?? 7,
  });
  if (!parsed.ok) return fail(parsed.error);
  const now = new Date();
  const [row] = await db
    .insert(announcements)
    .values({ title: parsed.data.title, body: parsed.data.body, audience: parsed.data.audience, level: parsed.data.level, endsAt: new Date(now.getTime() + parsed.data.days * 86_400_000), createdBy: admin.id })
    .returning({ id: announcements.id });
  const audiencePlans = parsed.data.audience === "todos" ? ["free", "premium"] : [parsed.data.audience];
  // Todo comunicado fica na central de notificações de quem é do público (lido ou não).
  const inbox = await recordAnnouncement({ id: row.id, title: parsed.data.title, body: parsed.data.body, plans: audiencePlans }, now);
  let pushNote = "";
  if (formData.get("push") === "on") {
    // No máximo um comunicado por notificação a cada 24 h (evita excesso de notificações).
    const [last] = await db.select({ at: max(announcements.pushSentAt) }).from(announcements);
    const lastPush = last?.at ?? null;
    if (lastPush && now.getTime() - lastPush.getTime() < 86_400_000) {
      pushNote = " A notificação não foi enviada: já houve um comunicado por notificação nas últimas 24 h.";
    } else {
      // Só para quem tem aparelho inscrito e não desligou "Comunicados da equipe" nos ajustes.
      const recipients = await db
        .selectDistinct({ userId: pushSubscriptions.userId })
        .from(pushSubscriptions)
        .innerJoin(users, eq(users.id, pushSubscriptions.userId))
        .innerJoin(profiles, eq(profiles.userId, pushSubscriptions.userId))
        .where(and(inArray(users.plan, audiencePlans), sql`coalesce(${profiles.notificationPrefs}->>'announcements', 'true') <> 'false'`));
      // Marcado antes do envio: se ele for interrompido, um segundo clique não manda tudo de novo.
      await db.update(announcements).set({ pushSentAt: now }).where(eq(announcements.id, row.id));
      const finished = await withinTime(pushAnnouncement({ id: row.id, title: parsed.data.title, body: parsed.data.body }, recipients, inbox, now), 15_000);
      pushNote = finished
        ? ` Notificação entregue em ${finished.sent} ${finished.sent === 1 ? "aparelho" : "aparelhos"}.`
        : ` A notificação está saindo para ${recipients.length} pessoas; o total aparece na lista quando terminar.`;
    }
  }
  await logAdminAction(admin, "criou_comunicado", null, { titulo: parsed.data.title, publico: parsed.data.audience, notificacao: formData.get("push") === "on" });
  refresh();
  return done(`Comunicado publicado.${pushNote}`);
}

export async function endAnnouncement(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.update(announcements).set({ endsAt: new Date() }).where(eq(announcements.id, parsed.data));
  await logAdminAction(admin, "encerrou_comunicado", null, { id: parsed.data });
  refresh();
  return done("Comunicado encerrado.");
}

/* ------------------------------- Feature flags ------------------------------ */

export async function toggleFlag(key: string, enabled: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!(key in FLAGS)) return fail("Funcionalidade desconhecida.");
  if (isLockedFlag(key as FlagKey)) return fail(`“${FLAGS[key as FlagKey].label}” está travada nesta versão do app.`);
  // Liberar a IA externa exige confirmar os requisitos no cartão "IA externa" (desligar pode aqui).
  if (key === "ia_externa" && enabled) return fail("Para liberar a IA externa, use o cartão “IA externa” e confirme os requisitos.");
  await setFlag(key as FlagKey, Boolean(enabled), admin.id);
  await logAdminAction(admin, enabled ? "ligou_funcionalidade" : "desligou_funcionalidade", null, { chave: key });
  refresh();
  return done(`${FLAGS[key as FlagKey].label}: ${enabled ? "ligado" : "desligado"}.`);
}

/* --------------------------------- Suporte --------------------------------- */

const supportReplySchema = z.object({
  id: zUuid,
  body: z.string({ error: "Escreva a resposta." }).trim().min(2, { error: "Escreva a resposta." }).max(SUPPORT_LIMITS.bodyMax, { error: `Resposta com até ${SUPPORT_LIMITS.bodyMax} caracteres.` }),
});

export async function adminReplyTicket(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = parse(supportReplySchema, { id: formData.get("id"), body: formData.get("body") });
  if (!parsed.ok) return fail(parsed.error);
  const result = await adminReply(admin.id, parsed.data.id, parsed.data.body);
  if (!result.ok) return fail(result.error);
  // Na auditoria, só o fato (o texto da conversa fica na solicitação).
  await logAdminAction(admin, "respondeu_solicitacao", null, { solicitacao: parsed.data.id });
  refresh();
  return done("Resposta enviada. A pessoa recebe o aviso na central de notificações.");
}

export async function adminChangeTicketStatus(id: string, status: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!isUuid(id) || !isSupportStatus(status)) return fail("Solicitação inválida.");
  const result = await adminSetStatus(id, status);
  if (!result.ok) return fail(result.error);
  await logAdminAction(admin, "alterou_status_solicitacao", null, { solicitacao: id, status });
  refresh();
  return done(`Status: ${SUPPORT_STATUS[status].label}.`);
}

/* ------------------------------ Versões e novidades ------------------------------ */

export async function saveReleaseNotes(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = parse(z.object({ id: zUuid, notes: z.string().trim().max(1000, { error: "Até 1.000 caracteres." }) }), { id: formData.get("id"), notes: formData.get("notes") ?? "" });
  if (!parsed.ok) return fail(parsed.error);
  if (!(await setReleaseNotes(parsed.data.id, parsed.data.notes || null))) return fail("Versão não encontrada.");
  await logAdminAction(admin, "editou_novidades", null, { versao: parsed.data.id });
  refresh();
  return done(parsed.data.notes ? "Novidades publicadas na central de ajuda." : "Novidades removidas.");
}

/* ------------------------------ Planos e benefícios ------------------------------ */

const couponSchema = z.object({
  code: z.string().trim().min(4, { error: "Código com 4 a 24 caracteres." }).max(24, { error: "Código com 4 a 24 caracteres." }),
  description: z.string().trim().min(3, { error: "Descreva o cupom." }).max(120, { error: "Descrição com até 120 caracteres." }),
  premiumDays: z.coerce.number().int().min(1, { error: "De 1 a 365 dias de Premium." }).max(365, { error: "De 1 a 365 dias de Premium." }),
  maxRedemptions: z.union([z.literal(""), z.coerce.number().int().min(1).max(100_000)]).optional(),
  expiresAt: z.union([z.literal(""), zDate]).optional(),
});

export async function adminCreateCoupon(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = parse(couponSchema, Object.fromEntries(formData));
  if (!parsed.ok) return fail(parsed.error);
  const d = parsed.data;
  const result = await createCoupon({
    code: d.code,
    description: d.description,
    premiumDays: d.premiumDays,
    maxRedemptions: typeof d.maxRedemptions === "number" ? d.maxRedemptions : null,
    expiresAt: d.expiresAt ? new Date(`${d.expiresAt}T23:59:59-03:00`) : null,
    createdBy: admin.id,
  });
  if (!result.ok) return fail(result.error);
  await logAdminAction(admin, "criou_cupom", null, { codigo: d.code.toUpperCase(), dias: d.premiumDays });
  refresh();
  return done("Cupom criado (sem cobrança).");
}

export async function adminToggleCoupon(id: string, active: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!isUuid(id)) return fail("Cupom inválido.");
  if (!(await setCouponActive(id, Boolean(active)))) return fail("Cupom não encontrado.");
  await logAdminAction(admin, active ? "reativou_cupom" : "encerrou_cupom", null, { cupom: id });
  refresh();
  return done(active ? "Cupom reativado." : "Cupom encerrado.");
}

export async function adminSetEntitlement(plan: string, entitlement: string, enabled: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!isPlan(plan) || !(entitlement in ENTITLEMENT_LABEL)) return fail("Opção inválida.");
  const result = await setPlanEntitlement(plan, entitlement as Entitlement, Boolean(enabled), admin.id);
  if (!result.ok) return fail(result.error);
  await logAdminAction(admin, "alterou_recursos_do_plano", null, { plano: plan, recurso: entitlement, incluido: Boolean(enabled) });
  refresh();
  return done(`${ENTITLEMENT_LABEL[entitlement as Entitlement]}: ${enabled ? "incluído" : "fora"} do plano ${plan === "premium" ? "Premium" : "Free"}.`);
}

/* -------------------------------- IA externa -------------------------------- */

const DIAGNOSTIC_RULES: Record<DiagnosticKind, { label: string; max: number; minutes: number }> = {
  conexao: { label: "de conexão", max: 20, minutes: 60 },
  rapido: { label: "rápido", max: 20, minutes: 24 * 60 },
  completo: { label: "completo", max: 3, minutes: 24 * 60 },
};

/**
 * Diagnóstico da IA externa com dados fictícios (nenhum dado de pessoas reais). Os testes que
 * gastam cota têm limite diário para não consumir a cota gratuita do app.
 */
export async function runAiDiagnosticAction(kind: DiagnosticKind): Promise<ActionResult> {
  const admin = await requireAdmin();
  const rule = DIAGNOSTIC_RULES[kind];
  if (!rule) return fail("Tipo de diagnóstico desconhecido.");
  if (!(await takeSlot(`ia-diagnostico:${kind}`, rule.max, rule.minutes))) {
    return fail(kind === "completo" ? "O teste completo pode rodar 3 vezes por dia (ele usa a cota gratuita). Tente amanhã." : "Muitos diagnósticos seguidos. Aguarde um pouco.");
  }
  const result = await runAiDiagnostic(kind, "painel");
  await logAdminAction(admin, "diagnostico_ia", null, { tipo: kind, ok: result.ok, neuronios: result.neurons });
  refresh();
  const failed = result.steps.filter((s) => !s.ok);
  const cost = result.neurons > 0 ? `, ${result.neurons} neurônios` : ", sem gastar cota";
  return result.ok
    ? done(`Diagnóstico ${rule.label}: ${result.steps.length} etapas aprovadas${cost}.`)
    : fail(`Diagnóstico ${rule.label}: ${failed.length} de ${result.steps.length} etapas com problema (${failed.map((f) => f.label).join("; ")}). Detalhes no cartão “IA externa”.`);
}

/**
 * Liberação da IA externa para o público: só com a confirmação explícita dos requisitos
 * (termos da Cloudflare, licença do modelo, privacidade e regras para menores). Fica registrada
 * na auditoria do painel.
 */
export async function enableExternalAi(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin({ recente: true, voltar: "/admin/sistema" });
  const required = ["termos", "licenca", "privacidade", "menores", "diagnostico", "plano", "protecao_dados"] as const;
  if (required.some((k) => formData.get(k) !== "on")) return fail("Confirme todos os requisitos para liberar a IA externa.");
  const last = await runAiDiagnostic("conexao", "painel");
  const plan = last.steps.find((s) => s.key === "plano");
  if (plan && !plan.ok && /Assinaturas pagas/.test(plan.detail)) return fail("Há assinatura paga na conta da Cloudflare: a IA externa só pode usar o plano gratuito.");
  if (!last.steps.filter((s) => s.key !== "plano").every((s) => s.ok)) return fail("A conexão com a Cloudflare não passou no diagnóstico. Corrija antes de liberar.");
  await setFlag("ia_externa", true, admin.id);
  await logAdminAction(admin, "liberou_ia_externa", null, { confirmacoes: [...required] });
  refresh();
  return done("IA externa liberada: maiores de 18 anos que consentirem passam a usá-la. Menores continuam no modo básico.");
}
