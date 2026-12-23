import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createShareLink } from "@/app/(app)/ajustes/actions";
import { createSupportTicket, replySupportTicket, resolveSupportTicket } from "@/app/(app)/ajuda/actions";
import { setNotificationRead } from "@/app/(app)/notificacoes/actions";
import { deleteUserAccount } from "@/app/admin/actions";
import { confirmMfaSetupAction, verifyMfaAction, verifyServerTokenAction } from "@/app/admin/mfa-actions";
import { DELETE as deletePush } from "@/app/api/push/subscription/route";
import { POST as assistantPost } from "@/app/api/assistant/route";
import { requireAdmin } from "@/lib/admin/auth";
import { MFA_MAX_FAILURES_PER_DAY, startTotpSetup } from "@/lib/admin/mfa";
import { totpAt, totpStep } from "@/lib/auth/totp";
import { encrypt } from "@/lib/crypto";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { purgeScheduledDeletions } from "@/lib/family/service";
import { notify } from "@/lib/notifications";
import { resolveShareLink } from "@/lib/share-links";
import { getTicket } from "@/lib/support";
import { actAs, birthDateForAge, createUser, expectRedirect, form, makeAdmin, type TestUser } from "./helpers";

let ana: TestUser;
let bia: TestUser;
let teen: TestUser;
let admin: TestUser;
const revoked: string[] = [];

/** Conexão fictícia com o Google Agenda, com a chave cifrada como em produção. */
async function connectGoogle(userId: string, refreshToken: string) {
  await db.insert(t.googleAccounts).values({
    userId,
    email: "agenda.ficticia@example.com",
    refreshTokenEnc: encrypt(refreshToken),
    accessTokenEnc: encrypt("acesso-ficticio"),
    accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
  });
}

beforeAll(async () => {
  ana = await createUser();
  bia = await createUser();
  admin = await createUser();
  teen = await createUser({ signup: { birthDate: birthDateForAge(15), guardianConsent: "on", guardianEmail: `resp.${Date.now()}@example.com` } });
  // Só o endereço de revogação do Google é simulado; nada sai para fora.
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname.endsWith("/revoke")) revoked.push(url.searchParams.get("token") ?? "");
    return new Response("{}", { status: 200 });
  });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  // Os arquivos de teste dividem o banco: não deixa contas, aparelhos nem auditoria para os outros.
  await db.delete(t.adminAuditLog).where(eq(t.adminAuditLog.adminId, admin.id));
  await db.delete(t.users).where(inArray(t.users.id, [ana.id, bia.id, teen.id, admin.id]));
});

describe("isolamento nas áreas novas (IDOR)", () => {
  it("Bia não lê, responde nem encerra a solicitação de suporte de Ana", async () => {
    actAs(ana);
    await expectRedirect(createSupportTicket(form({ kind: "duvida", subject: "Assunto só da Ana", body: "Texto particular da Ana para a equipe." })), /\/ajuda\/solicitacoes\//);
    const [ticket] = await db.select().from(t.supportTickets).where(eq(t.supportTickets.userId, ana.id));
    expect(await getTicket(bia.id, ticket!.id)).toBeNull();
    actAs(bia);
    expect(await replySupportTicket(ticket!.id, form({ body: "mensagem invasora" }))).toMatchObject({ ok: false });
    expect(await resolveSupportTicket(ticket!.id)).toMatchObject({ ok: false });
    const [after] = await db.select().from(t.supportTickets).where(eq(t.supportTickets.id, ticket!.id));
    expect(after!.status).toBe(ticket!.status);
    expect(await db.select().from(t.supportMessages).where(eq(t.supportMessages.ticketId, ticket!.id))).toHaveLength(1);
  });

  it("Bia não mexe nos avisos, nos aparelhos com notificação nem nas conversas de Ana", async () => {
    const { id } = await notify(ana.id, { category: "suporte", title: "Aviso da Ana", body: "Só dela", url: "/hoje", dedupeKey: `isolamento:${ana.id}` });
    const endpoint = `https://fcm.googleapis.com/fcm/send/ana-${Date.now()}`;
    await db.insert(t.pushSubscriptions).values({ userId: ana.id, endpoint, p256dh: "p", auth: "a" });
    const [conv] = await db.insert(t.aiConversations).values({ userId: ana.id, title: sealFor(ana.id)("Conversa da Ana") }).returning();
    actAs(bia);
    await setNotificationRead(id!, true);
    const [notice] = await db.select().from(t.notifications).where(eq(t.notifications.id, id!));
    expect(notice!.readAt).toBeNull();
    await deletePush(new Request("http://localhost/api/push/subscription", { method: "DELETE", body: JSON.stringify({ endpoint }) }));
    expect(await db.select().from(t.pushSubscriptions).where(and(eq(t.pushSubscriptions.endpoint, endpoint), eq(t.pushSubscriptions.userId, ana.id)))).toHaveLength(1);
    const res = await assistantPost(new Request("http://localhost/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: "oi", conversationId: conv!.id }) }) as Parameters<typeof assistantPost>[0]);
    expect(res.status).toBe(404);
  });
});

describe("link do profissional", () => {
  it("observações de adolescentes não aparecem; conta suspensa deixa de compartilhar na hora", async () => {
    actAs(ana);
    const adult = (await createShareLink(form({ label: "Personal", days: "7" }))) as { data: { token: string } };
    expect(await resolveShareLink(adult.data.token)).toMatchObject({ userId: ana.id, showNotes: true });
    // O adolescente só cria o link com a permissão do responsável: aqui vale um link já existente.
    actAs(teen);
    expect(await createShareLink(form({ label: "Professor", days: "7" }))).toMatchObject({ ok: false });
    await db.update(t.shareLinks).set({ userId: teen.id }).where(eq(t.shareLinks.userId, ana.id));
    const shared = await resolveShareLink(adult.data.token);
    expect(shared).toMatchObject({ userId: teen.id, showNotes: false });
    expect(shared).not.toHaveProperty("birthDate");
    await db.update(t.users).set({ suspendedAt: new Date() }).where(eq(t.users.id, teen.id));
    expect(await resolveShareLink(adult.data.token)).toBeNull();
    await db.update(t.users).set({ suspendedAt: null }).where(eq(t.users.id, teen.id));
  });
});

describe("exclusão revoga o acesso no Google", () => {
  it("pelo painel administrativo e pela exclusão pedida pelo responsável", async () => {
    await makeAdmin(admin);
    const target = await createUser();
    await connectGoogle(target.id, "chave-da-conta-excluida");
    await connectGoogle(teen.id, "chave-do-adolescente");
    actAs(admin);
    await expectRedirect(deleteUserAccount(form({ id: target.id, confirm: target.email })), "/admin/usuarios?excluida=1");
    expect(revoked).toContain("chave-da-conta-excluida");
    // Pedido de um responsável que acompanha a conta, com o prazo já vencido.
    await db.insert(t.guardianLinks).values({ teenId: teen.id, guardianId: ana.id, status: "ativo" });
    await db.update(t.users).set({ deletionScheduledFor: new Date(Date.now() - 1000), deletionRequestedBy: ana.id }).where(eq(t.users.id, teen.id));
    await purgeScheduledDeletions();
    expect(revoked).toContain("chave-do-adolescente");
    expect(await db.select().from(t.users).where(eq(t.users.id, teen.id))).toHaveLength(0);
  });
});

describe("verificação em duas etapas: casos-limite", () => {
  it("com o APP_SECRET trocado, o administrador recupera o acesso pelo token do servidor em vez de ficar trancado", async () => {
    // Um segredo cifrado com outra chave é ilegível, e a troca derruba as verificações das sessões.
    process.env.ADMIN_SETUP_TOKEN = "token-do-servidor-para-testes-0123456789";
    await db.update(t.sessions).set({ mfaVerifiedAt: null }).where(eq(t.sessions.userId, admin.id));
    await db.update(t.mfaFactors).set({ secretEnc: "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAA" }).where(eq(t.mfaFactors.userId, admin.id));
    actAs(admin);
    await expectRedirect(requireAdmin(), "/admin/verificar");
    await expectRedirect(verifyServerTokenAction(form({ token: process.env.ADMIN_SETUP_TOKEN })), "/admin");
    await expectRedirect(requireAdmin(), "/admin/seguranca");
    const secret = await startTotpSetup(admin.id);
    expect(await confirmMfaSetupAction(form({ code: totpAt(secret, totpStep(Date.now())) }))).toMatchObject({ ok: true });
    expect((await requireAdmin()).id).toBe(admin.id);
    delete process.env.ADMIN_SETUP_TOKEN;
  });

  it("20 erros em um dia bloqueiam mesmo respeitando os intervalos de 15 minutos", async () => {
    const key = `mfa:${admin.id}`;
    await db.delete(t.authAttempts).where(eq(t.authAttempts.key, key));
    const old = new Date(Date.now() - 3 * 3_600_000);
    await db.insert(t.authAttempts).values(Array.from({ length: MFA_MAX_FAILURES_PER_DAY }, () => ({ key, success: false, createdAt: old })));
    actAs(admin);
    expect(await verifyMfaAction(form({ code: "123456" }))).toMatchObject({ ok: false, error: expect.stringMatching(/Muitos códigos errados/) });
    await db.delete(t.authAttempts).where(eq(t.authAttempts.key, key));
  });
});
