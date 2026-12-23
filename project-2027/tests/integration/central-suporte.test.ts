import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSupportTicket, replySupportTicket, resolveSupportTicket, saveAppRating } from "@/app/(app)/ajuda/actions";
import { adminChangeTicketStatus, adminReplyTicket } from "@/app/admin/actions";
import { openRows } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { appRatings, hydrationLogs, notifications, profiles, pushSubscriptions, supportMessages, supportTickets, users } from "@/lib/db/schema";
import { HELP_ARTICLES } from "@/lib/help/content";
import { adminListTickets, firstSteps, getTicket, listTickets, purgeOldTickets, ratingSummary, supportOverview } from "@/lib/support";
import { actAs, createUser, expectRedirect, form, signOut, type TestUser, makeAdmin } from "./helpers";
import { request } from "./request";

const push = vi.hoisted(() => ({ sent: [] as Array<{ endpoint: string; title: string; body: string; url: string }> }));
vi.mock("web-push", () => ({
  setVapidDetails: () => {},
  sendNotification: async (sub: { endpoint: string }, body: string) => {
    push.sent.push({ endpoint: sub.endpoint, ...JSON.parse(body) });
    return { statusCode: 201 };
  },
}));

let ana: TestUser;
let bia: TestUser;
let admin: TestUser;
const devices: string[] = [];

const ticketForm = (patch: Record<string, string> = {}) =>
  form({ kind: "problema", subject: "Não consigo importar a foto", body: "Tirei a foto da ficha e a leitura veio vazia.", area: "treino", includeDevice: "on", ...patch });

async function newTicket(user: TestUser, patch: Record<string, string> = {}): Promise<string> {
  actAs(user);
  let target = "";
  try {
    await createSupportTicket(ticketForm(patch));
  } catch (error) {
    target = String((error as { digest?: string }).digest ?? "");
  }
  const id = /\/ajuda\/solicitacoes\/([0-9a-f-]{36})\?nova=1/.exec(target)?.[1];
  expect(id, target).toBeTruthy();
  return id!;
}

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "chave-publica-de-teste";
  process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";
  ana = await createUser();
  bia = await createUser();
  admin = await createUser();
  await makeAdmin(admin);
  for (const u of [ana, bia]) {
    devices.push(u.id);
    await db.insert(pushSubscriptions).values({ userId: u.id, endpoint: `https://push.example/${u.id}`, p256dh: "p", auth: "a" });
  }
});

afterAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "";
  process.env.VAPID_PRIVATE_KEY = "";
  // Banco compartilhado entre os arquivos: sem aparelhos extras nem administradores extras.
  await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.userId, devices));
  await db.update(users).set({ role: "user" }).where(eq(users.id, admin.id));
});

describe("central de suporte", () => {
  it("abre a solicitação com a primeira mensagem, o aparelho resumido (com permissão) e a versão", async () => {
    request.headers.set("user-agent", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1");
    const id = await newTicket(ana);
    const t = await getTicket(ana.id, id);
    expect(t).toMatchObject({ kind: "problema", status: "aberto", area: "treino", device: "iPhone (iOS 17.4) · Safari", appVersion: "local", messages: 1 });
    expect(t!.messageList).toEqual([expect.objectContaining({ author: "pessoa", body: "Tirei a foto da ficha e a leitura veio vazia." })]);
    // Sem a permissão, nada do aparelho é guardado.
    const other = await newTicket(ana, { includeDevice: "", subject: "Outra dúvida", kind: "duvida" });
    expect((await getTicket(ana.id, other))!.device).toBeNull();
    request.headers.delete("user-agent");
  });

  it("valida os campos e limita 5 solicitações por dia", async () => {
    actAs(bia);
    expect(await createSupportTicket(ticketForm({ subject: "x" }))).toMatchObject({ ok: false });
    expect(await createSupportTicket(ticketForm({ body: "curto" }))).toMatchObject({ ok: false });
    expect(await createSupportTicket(ticketForm({ kind: "outro" }))).toMatchObject({ ok: false });
    for (let i = 0; i < 5; i++) await newTicket(bia, { subject: `Sugestão ${i}`, kind: "sugestao" });
    actAs(bia);
    const blocked = await createSupportTicket(ticketForm({ subject: "Mais uma" }));
    expect(blocked).toMatchObject({ ok: false });
    expect((blocked as { error: string }).error).toMatch(/5 solicitações/);
  });

  it("cada pessoa só vê e responde as próprias solicitações", async () => {
    const [mine] = await listTickets(ana.id);
    expect(await getTicket(bia.id, mine!.id)).toBeNull();
    actAs(bia);
    expect(await replySupportTicket(mine!.id, form({ body: "Intrometido" }))).toMatchObject({ ok: false, error: "Solicitação não encontrada." });
    expect(await resolveSupportTicket(mine!.id)).toMatchObject({ ok: false });
    expect(openRows(ana.id, await db.select().from(supportMessages).where(eq(supportMessages.ticketId, mine!.id))).some((m) => m.body === "Intrometido")).toBe(false);
    // Pessoa comum não usa as ações da equipe.
    await expect(adminReplyTicket(form({ id: mine!.id, body: "Resposta falsa" }))).rejects.toThrow();
  });

  it("a equipe responde: status muda, a pessoa é avisada (sem o texto na notificação) e pode responder de volta", async () => {
    const id = (await listTickets(ana.id)).find((t) => t.subject === "Não consigo importar a foto")!.id;
    push.sent = [];
    actAs(admin);
    expect(await adminReplyTicket(form({ id, body: "Tente com mais luz e a folha reta. Pode mandar outra foto?" }))).toMatchObject({ ok: true });
    expect((await getTicket(ana.id, id))!.status).toBe("respondido");
    const [n] = await db.select().from(notifications).where(and(eq(notifications.userId, ana.id), eq(notifications.category, "suporte")));
    expect(n).toMatchObject({ title: "A equipe respondeu", url: `/ajuda/solicitacoes/${id}` });
    expect(n!.body).not.toContain("Tente com mais luz");
    const sent = push.sent.find((p) => p.endpoint.endsWith(ana.id) && p.title === "A equipe respondeu");
    expect(sent?.body).not.toContain("Tente com mais luz");

    actAs(ana);
    expect(await replySupportTicket(id, form({ body: "Deu certo com mais luz, obrigada!" }))).toMatchObject({ ok: true });
    expect((await getTicket(ana.id, id))!.status).toBe("aberto");
    expect(await resolveSupportTicket(id)).toMatchObject({ ok: true });
    expect((await getTicket(ana.id, id))!).toMatchObject({ status: "resolvido", messages: 3 });

    // Quem desligou o aviso de suporte no celular continua vendo na central.
    const [p] = await db.select().from(profiles).where(eq(profiles.userId, ana.id));
    await db.update(profiles).set({ notificationPrefs: { ...p!.notificationPrefs, support: false } }).where(eq(profiles.userId, ana.id));
    push.sent = [];
    actAs(admin);
    expect(await adminReplyTicket(form({ id, body: "Que bom! Qualquer coisa, estamos aqui." }))).toMatchObject({ ok: true });
    expect(push.sent.filter((s) => s.endpoint.endsWith(ana.id))).toEqual([]);
    expect((await db.select().from(notifications).where(and(eq(notifications.userId, ana.id), eq(notifications.category, "suporte")))).length).toBe(2);

    expect(await adminChangeTicketStatus(id, "resolvido")).toMatchObject({ ok: true });
    expect(await adminChangeTicketStatus(id, "inventado")).toMatchObject({ ok: false });
    const queue = await adminListTickets({ status: "aberto" });
    expect(queue.every((t) => t.status === "aberto")).toBe(true);
    const overview = await supportOverview();
    expect(overview.byStatus.resolvido).toBeGreaterThanOrEqual(1);
    expect(overview.medianFirstReplyHours).not.toBeNull();
  });

  it("avaliação voluntária: uma por pessoa, pode mudar; o resumo deixa contas de teste de fora", async () => {
    actAs(bia);
    expect(await saveAppRating(form({ score: "6" }))).toMatchObject({ ok: false });
    expect(await saveAppRating(form({ score: "4", comment: "Gostei da ficha." }))).toMatchObject({ ok: true });
    expect(await saveAppRating(form({ score: "5", comment: "Agora com a central, melhor ainda." }))).toMatchObject({ ok: true });
    const rows = await db.select().from(appRatings).where(eq(appRatings.userId, bia.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ score: 5 });
    // As contas destes testes são de teste (example.com): ficam fora do resumo.
    const before = await ratingSummary();
    await db.update(users).set({ isTest: false }).where(eq(users.id, bia.id));
    const after = await ratingSummary();
    expect(after.count).toBe(before.count + 1);
    expect(after.comments.some((c) => c.comment === "Agora com a central, melhor ainda.")).toBe(true);
    await db.update(users).set({ isTest: true }).where(eq(users.id, bia.id));
  });

  it("primeiros passos marcados pelo que a pessoa fez de verdade; cada passo tem um artigo", async () => {
    const before = await firstSteps(bia.id);
    expect(before.find((s) => s.key === "notificacoes")?.done).toBe(true); // tem aparelho inscrito
    expect(before.find((s) => s.key === "agua")?.done).toBe(false);
    await db.insert(hydrationLogs).values({ userId: bia.id, date: new Date().toISOString().slice(0, 10), amountMl: 250 });
    expect((await firstSteps(bia.id)).find((s) => s.key === "agua")?.done).toBe(true);
    for (const s of before) expect(HELP_ARTICLES.some((a) => a.slug === s.article), s.article).toBe(true);
  });

  it("excluir a conta apaga as solicitações; resolvidas há mais de 1 ano são limpas", async () => {
    const someone = await createUser();
    const id = await newTicket(someone, { subject: "Vou sair" });
    await db.delete(users).where(eq(users.id, someone.id));
    expect(await db.select().from(supportTickets).where(eq(supportTickets.id, id))).toEqual([]);
    expect(await db.select().from(supportMessages).where(eq(supportMessages.ticketId, id))).toEqual([]);

    const old = await newTicket(ana, { subject: "Antiga" });
    await db.update(supportTickets).set({ status: "resolvido", resolvedAt: new Date(Date.now() - 400 * 86_400_000) }).where(eq(supportTickets.id, old));
    await purgeOldTickets();
    expect(await db.select().from(supportTickets).where(eq(supportTickets.id, old))).toEqual([]);
    expect((await listTickets(ana.id)).length).toBeGreaterThan(0);
  });

  it("sem sessão, abrir solicitação leva ao login", async () => {
    signOut();
    await expectRedirect(createSupportTicket(ticketForm()), /\/entrar/);
  });
});
