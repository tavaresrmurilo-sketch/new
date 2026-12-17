"use server";

import { and, eq, inArray, max, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, fail, parse, type ActionResult } from "@/lib/actions";
import { logAdminAction } from "@/lib/admin/audit";
import { adminCount, requireAdmin } from "@/lib/admin/auth";
import { sendVerification } from "@/lib/auth/account-email";
import { maskEmail } from "@/lib/auth/pending-email";
import { isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { getSession } from "@/lib/auth/session";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { announcements, profiles, pushSubscriptions, sessions, users } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { FLAGS, setFlag, type FlagKey } from "@/lib/flags";
import { isPlan } from "@/lib/plans";
import { openPath } from "@/lib/notification-categories";
import { markPushed, recordAnnouncement } from "@/lib/notifications";
import { sendPush } from "@/lib/push";
import { revalidatePath } from "next/cache";
import { adminReply, adminSetStatus } from "@/lib/support";
import { isSupportStatus, SUPPORT_LIMITS, SUPPORT_STATUS } from "@/lib/support-options";
import { isUuid, zUuid } from "@/lib/validation";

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
  const key = `admin-claim:${session.user.id}`;
  if (await isRateLimited(key, 5, 15)) return fail("Muitas tentativas. Aguarde 15 minutos.");
  const expected = process.env.ADMIN_SETUP_TOKEN?.trim() ?? "";
  const given = String(formData.get("token") ?? "").trim();
  if (expected.length < 24) return fail("A ativação não está configurada no servidor.");
  if ((await adminCount()) > 0) return fail("Já existe um administrador. Peça a ele para conceder o acesso.");
  if (!given || !safeEqual(given, expected)) {
    await recordAttempt(key, false);
    return fail("Token incorreto.");
  }
  await db.update(users).set({ role: "admin" }).where(eq(users.id, session.user.id));
  await logAdminAction({ id: session.user.id, email: session.user.email }, "ativou_primeiro_admin", session.user.id);
  redirect("/admin");
}

/* ---------------------------------- Contas ---------------------------------- */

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
    await db.delete(sessions).where(eq(sessions.userId, target.id));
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
  const removed = await db.delete(sessions).where(eq(sessions.userId, target.id)).returning({ id: sessions.id });
  await logAdminAction(admin, "encerrou_sessoes", target.id, { sessoes: removed.length });
  refresh();
  return done(`${removed.length} ${removed.length === 1 ? "sessão encerrada" : "sessões encerradas"}.`);
}

export async function setUserPlan(id: string, plan: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = await targetUser(id);
  if (!target) return fail("Conta não encontrada.");
  if (!isPlan(plan)) return fail("Plano inválido.");
  await db.update(users).set({ plan }).where(eq(users.id, target.id));
  await logAdminAction(admin, "alterou_plano", target.id, { plano: plan });
  refresh();
  return done(`Plano alterado para ${plan === "premium" ? "Premium" : "Free"} (sem cobrança).`);
}

export async function setUserRole(id: string, role: "admin" | "user"): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = await targetUser(id);
  if (!target) return fail("Conta não encontrada.");
  if (role !== "admin" && role !== "user") return fail("Papel inválido.");
  if (target.id === admin.id) return fail("Você não pode alterar o próprio papel. Peça a outro administrador.");
  if (role === "admin" && target.suspendedAt) return fail("Reative a conta antes de torná-la administradora.");
  await db.update(users).set({ role }).where(eq(users.id, target.id));
  await logAdminAction(admin, role === "admin" ? "concedeu_admin" : "retirou_admin", target.id);
  refresh();
  return done(role === "admin" ? "Agora esta conta é administradora." : "Papel de administrador retirado.");
}

export async function resendUserVerification(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!emailAvailable()) return fail("O envio de e-mails não está configurado.");
  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!target) return fail("Conta não encontrada.");
  if (target.emailVerifiedAt) return done("Este e-mail já está confirmado.");
  const result = await sendVerification({ id: target.id, email: target.email, name: target.name });
  await logAdminAction(admin, "reenviou_confirmacao", target.id);
  return result.ok ? done("Link de confirmação enviado.") : fail("Não foi possível enviar agora (limite ou provedor).");
}

const deleteSchema = z.object({ id: zUuid, confirm: z.string().trim().max(200) });

export async function deleteUserAccount(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = parse(deleteSchema, { id: formData.get("id"), confirm: formData.get("confirm") });
  if (!parsed.ok) return fail(parsed.error);
  const target = await targetUser(parsed.data.id);
  if (!target) return fail("Conta não encontrada.");
  if (target.id === admin.id) return fail("Para excluir a própria conta, use Ajustes › Seus dados.");
  if (target.role === "admin") return fail("Retire o papel de administrador antes de excluir esta conta.");
  if (parsed.data.confirm.toLowerCase() !== target.email) return fail("Digite o e-mail da conta para confirmar.");
  await db.delete(users).where(eq(users.id, target.id));
  await logAdminAction(admin, "excluiu_conta", target.id, { email: maskEmail(target.email) });
  refresh();
  redirect("/admin/usuarios?excluida=1");
}

/* -------------------------------- Comunicados ------------------------------- */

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
      let delivered = 0;
      for (let i = 0; i < recipients.length; i += 4) {
        const batch = recipients.slice(i, i + 4);
        const results = await Promise.all(
          batch.map(async (r) => {
            const notificationId = inbox.get(r.userId);
            const result = await sendPush(r.userId, { title: parsed.data.title, body: parsed.data.body, url: notificationId ? openPath(notificationId) : "/hoje", tag: "comunicado" });
            if (result.sent > 0 && notificationId) await markPushed(notificationId, now);
            return result;
          }),
        );
        delivered += results.reduce((n, r) => n + r.sent, 0);
      }
      await db.update(announcements).set({ pushSentAt: now, pushRecipients: delivered }).where(eq(announcements.id, row.id));
      pushNote = ` Notificação entregue em ${delivered} ${delivered === 1 ? "aparelho" : "aparelhos"}.`;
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
