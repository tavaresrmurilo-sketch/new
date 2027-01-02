import { and, eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createAnnouncement } from "@/app/admin/actions";
import { GET as openRoute } from "@/app/(app)/notificacoes/abrir/[id]/route";
import { markAllNotificationsRead, setNotificationRead } from "@/app/(app)/notificacoes/actions";
import { POST as snooze } from "@/app/api/push/snooze/route";
import { db } from "@/lib/db";
import { announcements, dailyActivity, notifications, profiles, pushSubscriptions, referrals, snoozedReminders, users } from "@/lib/db/schema";
import { countUnread, listNotifications, notify, purgeOldNotifications } from "@/lib/notifications";
import { evaluateReferrals, getOrCreateReferralCode } from "@/lib/referrals";
import { dailyCleanup, runMorningDigest, runReminders } from "@/lib/reminders-runner";
import { actAs, createUser, form, signOut, today, type TestUser, makeAdmin } from "./helpers";

const push = vi.hoisted(() => ({ sent: [] as Array<{ endpoint: string; title: string; body: string; url: string; tag?: string }> }));
vi.mock("web-push", () => ({
  setVapidDetails: () => {},
  sendNotification: async (sub: { endpoint: string }, body: string) => {
    push.sent.push({ endpoint: sub.endpoint, ...JSON.parse(body) });
    return { statusCode: 201 };
  },
}));

let ana: TestUser;
let bia: TestUser;
/** Contas deste arquivo com aparelho: removidos no fim (o executor processa todas as contas do banco compartilhado). */
const withDevice: string[] = [];
async function addDevice(user: TestUser) {
  withDevice.push(user.id);
  await db.insert(pushSubscriptions).values({ userId: user.id, endpoint: `https://push.example/${user.id}`, p256dh: "p", auth: "a" });
}
const at = (hhmm: string) => new Date(`${today()}T${hhmm}:00-03:00`);
const sentTo = (user: TestUser) => push.sent.filter((p) => p.endpoint.endsWith(user.id));
const openPathRe = /^\/notificacoes\/abrir\/([0-9a-f-]{36})$/;

async function prefs(user: TestUser, patch: Record<string, unknown>) {
  const [p] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
  await db
    .update(profiles)
    .set({ notificationPrefs: { ...p!.notificationPrefs, ...patch } })
    .where(eq(profiles.userId, user.id));
}

const open = (id: string) => openRoute(new NextRequest(`https://app.test/notificacoes/abrir/${id}`), { params: Promise.resolve({ id }) });

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "chave-publica-de-teste";
  process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";
  ana = await createUser();
  bia = await createUser();
  for (const u of [ana, bia]) {
    await addDevice(u);
    await prefs(u, { habitsTime: "20:30", maxPerDay: 0, quietHours: false });
  }
});

afterAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "";
  process.env.VAPID_PRIVATE_KEY = "";
  if (withDevice.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.userId, withDevice));
});

describe("central de notificações", () => {
  it("o lembrete enviado entra na central com a tela dele; o toque abre e marca como lido (só na própria conta)", async () => {
    push.sent = [];
    await runReminders(at("20:30"));
    const habit = sentTo(ana).find((p) => /hábitos? hoje$/.test(p.title));
    expect(habit?.url).toMatch(openPathRe);
    const id = openPathRe.exec(habit!.url)![1]!;
    const [row] = await db.select().from(notifications).where(eq(notifications.id, id));
    expect(row).toMatchObject({ userId: ana.id, category: "habitos", url: "/hoje#habitos", tag: "habitos", dedupeKey: `habitos:${today()}`, readAt: null });
    expect(row!.pushedAt).not.toBeNull();
    expect(await countUnread(ana.id)).toBeGreaterThanOrEqual(1);

    // Controle de duplicidade: a execução seguinte não cria outro aviso nem repete no celular.
    const before = (await db.select().from(notifications).where(eq(notifications.userId, ana.id))).length;
    await runReminders(at("20:31"));
    expect((await db.select().from(notifications).where(eq(notifications.userId, ana.id))).length).toBe(before);
    expect(sentTo(ana).filter((p) => /hábitos? hoje$/.test(p.title))).toHaveLength(1);

    // Outra conta não abre (nem marca como lido) o aviso de Ana.
    actAs(bia);
    const denied = await open(id);
    expect(denied.status).toBe(303);
    expect(new URL(denied.headers.get("location")!).pathname).toBe("/notificacoes");
    expect((await db.select().from(notifications).where(eq(notifications.id, id)))[0]!.readAt).toBeNull();

    // Sem sessão: passa pelo login e volta para o mesmo aviso.
    signOut();
    const login = new URL((await open(id)).headers.get("location")!);
    expect(login.pathname).toBe("/entrar");
    expect(login.searchParams.get("next")).toBe(`/notificacoes/abrir/${id}`);

    actAs(ana);
    const ok = await open(id);
    expect(ok.status).toBe(303);
    const target = new URL(ok.headers.get("location")!);
    expect(`${target.pathname}${target.hash}`).toBe("/hoje#habitos");
    expect((await db.select().from(notifications).where(eq(notifications.id, id)))[0]!.readAt).not.toBeNull();
    // Id inválido também só volta para a central.
    expect(new URL((await open("nao-e-um-id")).headers.get("location")!).pathname).toBe("/notificacoes");
  });

  it("aviso repetido com a mesma etiqueta substitui o anterior ainda não lido", async () => {
    const first = await notify(ana.id, { title: "Hora de beber água", body: "0,5 de 2 L", url: "/nutricao/agua", tag: "agua", dedupeKey: "t:agua:1" });
    const other = await notify(ana.id, { title: "Hora do almoço", body: "Planejado: salada.", url: "/nutricao", tag: "refeicao", dedupeKey: "t:almoco:1" });
    const second = await notify(ana.id, { title: "Hora de beber água", body: "1 de 2 L", url: "/nutricao/agua", tag: "agua", dedupeKey: "t:agua:2" });
    const rows = await db.select().from(notifications).where(inArray(notifications.id, [first.id!, other.id!, second.id!]));
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(first.id!)!.readAt).not.toBeNull();
    expect(byId.get(second.id!)!.readAt).toBeNull();
    expect(byId.get(other.id!)!.readAt).toBeNull();
    expect(byId.get(second.id!)!.category).toBe("hidratacao");
    expect(byId.get(other.id!)!.category).toBe("alimentacao");
    // A mesma chave nunca gera outro aviso.
    expect(await notify(ana.id, { title: "x", body: "y", url: "/hoje", dedupeKey: "t:agua:2" })).toMatchObject({ id: second.id, created: false });
    // Links externos nunca entram: viram a tela inicial do app.
    const unsafe = await notify(ana.id, { title: "x", body: "y", url: "//golpe.example", dedupeKey: "t:link" });
    expect((await db.select().from(notifications).where(eq(notifications.id, unsafe.id!)))[0]!.url).toBe("/hoje");
  });

  it("lista com filtros e páginas, sem pular avisos com o mesmo horário", async () => {
    const same = new Date();
    for (let i = 0; i < 5; i++) await notify(bia.id, { title: `Aviso ${i}`, body: "", url: "/hoje", tag: `t-${i}`, dedupeKey: `t:pagina:${i}` }, { now: same });
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof listNotifications>> = await listNotifications(bia.id, { limit: 2, before: cursor ? { at: new Date(Number(cursor.split("_")[0])), id: cursor.split("_")[1]! } : null });
      seen.push(...page.items.map((i) => i.id));
      cursor = page.next;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe((await db.select().from(notifications).where(eq(notifications.userId, bia.id))).length);

    const water = await listNotifications(ana.id, { category: "hidratacao" });
    expect(water.items.every((i) => i.category === "hidratacao")).toBe(true);
    const unread = await listNotifications(ana.id, { unread: true });
    expect(unread.items.every((i) => i.readAt === null)).toBe(true);
    // A lista de uma conta nunca traz avisos de outra.
    const anaIds = new Set((await listNotifications(ana.id, { limit: 100 })).items.map((i) => i.id));
    expect(anaIds.size).toBeGreaterThan(0);
    expect((await listNotifications(bia.id, { limit: 100 })).items.some((i) => anaIds.has(i.id))).toBe(false);
  });

  it("marcar como lida, não lida e todas: só na própria conta", async () => {
    const { id } = await notify(ana.id, { title: "Para marcar", body: "", url: "/hoje", dedupeKey: "t:marcar" });
    actAs(bia);
    expect(await setNotificationRead(id!, true)).toMatchObject({ ok: false, error: "Notificação não encontrada." });
    const biaUnread = await countUnread(bia.id);
    actAs(ana);
    expect(await setNotificationRead(id!, true)).toMatchObject({ ok: true });
    expect(await setNotificationRead(id!, false)).toMatchObject({ ok: true, message: "Marcada como não lida." });
    expect(await markAllNotificationsRead()).toMatchObject({ ok: true });
    expect(await countUnread(ana.id)).toBe(0);
    expect(await countUnread(bia.id)).toBe(biaUnread);
  });

  it("adiar pelo aviso guarda a tela de destino; o lembrete adiado volta como aviso novo", async () => {
    const { id } = await notify(bia.id, { title: "Lembrete adiado de teste", body: "5 minutos já ajudam.", url: "/recuperacao/mobilidade", tag: "teste-adiado", dedupeKey: "t:alongar" });
    actAs(bia);
    const res = await snooze(
      new Request("https://app.test/api/push/snooze", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://app.test" },
        body: JSON.stringify({ title: "Lembrete adiado de teste", body: "5 minutos já ajudam.", url: `/notificacoes/abrir/${id}`, tag: "teste-adiado" }),
      }),
    );
    expect(res.status).toBe(200);
    const [snoozed] = await db.select().from(snoozedReminders).where(eq(snoozedReminders.userId, bia.id));
    expect(snoozed!.url).toBe("/recuperacao/mobilidade");
    expect((await db.select().from(notifications).where(eq(notifications.id, id!)))[0]!.readAt).not.toBeNull();

    await db.update(snoozedReminders).set({ sendAt: new Date(Date.now() - 60_000) }).where(eq(snoozedReminders.id, snoozed!.id));
    push.sent = [];
    await runReminders(new Date());
    // Etiqueta própria: um lembrete normal que saia na mesma execução (ex.: alongamento às 22h) não o substitui.
    const again = sentTo(bia).find((p) => p.title === "Lembrete adiado de teste");
    const newId = openPathRe.exec(again?.url ?? "")?.[1];
    expect(newId).toBeTruthy();
    expect(newId).not.toBe(id);
    expect((await db.select().from(notifications).where(eq(notifications.id, newId!)))[0]).toMatchObject({ dedupeKey: `adiado:${snoozed!.id}`, readAt: null, url: "/recuperacao/mobilidade" });
  });

  it("resumo do dia no horário escolhido, com os itens escolhidos (inclusive pelo cron diário)", async () => {
    const carla = await createUser();
    await addDevice(carla);
    await prefs(carla, { summaryTime: "09:00", summaryItems: ["agua", "sono"], maxPerDay: 0, quietHours: false });
    push.sent = [];
    await runMorningDigest(at("08:30"));
    expect(sentTo(carla)).toEqual([]);
    await runMorningDigest(at("09:10"));
    const summary = sentTo(carla).find((p) => p.title === "Bom dia! Seu dia");
    expect(summary?.body).toMatch(/^Hoje: meta de água: [\d,]+ L, dormir às \d\d:\d\d\.$/);
    const [row] = await db.select().from(notifications).where(and(eq(notifications.userId, carla.id), eq(notifications.dedupeKey, `resumo:${today()}`)));
    expect(row).toMatchObject({ category: "resumos", url: "/hoje" });
    // Uma vez por dia, mesmo com o agendador de 15 em 15 minutos.
    await runReminders(at("09:15"));
    expect(sentTo(carla).filter((p) => p.title === "Bom dia! Seu dia")).toHaveLength(1);
  });

  it("comunicado fica na central de todo o público; no celular, só de quem não desligou", async () => {
    const admin = await createUser();
    await makeAdmin(admin);
    await prefs(bia, { announcements: false });
    // Libera o limite de um comunicado por notificação a cada 24 h (outros testes podem ter enviado).
    await db.update(announcements).set({ pushSentAt: null });
    push.sent = [];
    actAs(admin);
    try {
      expect(await createAnnouncement(form({ title: "Novidade na central", body: "Agora os avisos ficam guardados.", audience: "todos", level: "info", days: "7", push: "on" }))).toMatchObject({ ok: true });
    } finally {
      // O banco é compartilhado: outros arquivos testam a ativação do primeiro administrador e os comunicados ativos.
      await db.update(users).set({ role: "user" }).where(eq(users.id, admin.id));
      await db.update(announcements).set({ endsAt: new Date() }).where(eq(announcements.title, "Novidade na central"));
    }
    const rows = (await db.select().from(notifications)).filter((n) => n.title === "Novidade na central");
    const owners = new Set(rows.map((r) => r.userId));
    expect(owners.has(ana.id) && owners.has(bia.id)).toBe(true);
    expect(rows.every((r) => r.category === "comunicados")).toBe(true);
    expect(sentTo(ana).some((p) => p.title === "Novidade na central" && openPathRe.test(p.url))).toBe(true);
    expect(sentTo(bia).some((p) => p.title === "Novidade na central")).toBe(false);
    expect(rows.find((r) => r.userId === ana.id)!.pushedAt).not.toBeNull();
    expect(rows.find((r) => r.userId === bia.id)!.pushedAt).toBeNull();
  });

  it("convite validado avisa quem convidou, sem dizer quem entrou", async () => {
    const referrer = await createUser();
    await addDevice(referrer);
    const code = await getOrCreateReferralCode(referrer.id);
    const friend = await createUser({ signup: { email: `amiga.${Date.now().toString(36)}@gmail.com`, referralCode: code, name: "Fernanda Amiga" } });
    const d0 = new Date().toISOString().slice(0, 10);
    const d1 = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await db.insert(dailyActivity).values([{ userId: friend.id, date: d0 }, { userId: friend.id, date: d1 }]).onConflictDoNothing();
    push.sent = [];
    expect(await evaluateReferrals(new Date(), referrer.id)).toMatchObject({ validated: 1 });
    const [row] = await db.select().from(notifications).where(and(eq(notifications.userId, referrer.id), eq(notifications.category, "convites")));
    expect(row).toMatchObject({ title: "Convite validado", url: "/convites" });
    expect(row!.body).not.toContain("Fernanda");
    expect(sentTo(referrer).some((p) => p.title === "Convite validado")).toBe(true);
    const [ref] = await db.select().from(referrals).where(eq(referrals.referredId, friend.id));
    expect(row!.dedupeKey).toBe(`convite:${ref!.id}`);
  });

  it("o histórico fica guardado por 90 dias", async () => {
    const old = await notify(bia.id, { title: "Antigo", body: "", url: "/hoje", dedupeKey: "t:antigo" }, { now: new Date(Date.now() - 91 * 86_400_000) });
    const recent = await notify(bia.id, { title: "Recente", body: "", url: "/hoje", dedupeKey: "t:recente" });
    await purgeOldNotifications();
    expect(await db.select().from(notifications).where(eq(notifications.id, old.id!))).toEqual([]);
    expect(await db.select().from(notifications).where(eq(notifications.id, recent.id!))).toHaveLength(1);
  });

  it("com o banco perto de encher, só os lembretes de rotina passam a ficar 30 dias", async () => {
    const save = async (days: number, tag: string) =>
      (await notify(bia.id, { title: `${tag} ${days}`, body: "", url: "/hoje", tag, dedupeKey: `t:espaco:${tag}:${days}` }, { now: new Date(Date.now() - days * 86_400_000) })).id!;
    const ids = [await save(31, "agua"), await save(31, "refeicao"), await save(29, "agua"), await save(31, "tarefa-1"), await save(31, "suporte")];
    const left = async () => (await db.select({ title: notifications.title }).from(notifications).where(inArray(notifications.id, ids))).map((n) => n.title).sort();
    // Com espaço, nada muda.
    await dailyCleanup();
    expect(await left()).toHaveLength(5);
    vi.stubEnv("DATABASE_STORAGE_MB", "1");
    await dailyCleanup();
    vi.unstubAllEnvs();
    expect(await left()).toEqual(["agua 29", "suporte 31", "tarefa-1 31"]);
  });
});
