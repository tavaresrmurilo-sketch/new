import "server-only";
import { and, count, desc, eq, gt, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { cache } from "react";
import { protectedValue } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { notifications, profiles } from "@/lib/db/schema";
import { categoryOfTag, notificationIdFromPath, openPath, safeAppPath, type NotificationCategory } from "@/lib/notification-categories";
import { sendPush, type PushCount } from "@/lib/push";

/**
 * Central de notificações. Todo aviso do app passa por `notify`: entra no histórico da pessoa uma
 * única vez (chave de duplicidade) e, quando pedido, vai ao celular com um link que abre a tela
 * certa e marca o aviso como lido. O envio em si continua o mesmo (`sendPush`, service worker).
 */

export type NotifyInput = {
  /** Padrão: deduzida da etiqueta. */
  category?: NotificationCategory;
  title: string;
  body: string;
  /** Tela do app aberta ao tocar. */
  url: string;
  tag?: string | null;
  dedupeKey: string;
};

export type NotifyResult = { id: string | null; created: boolean; sent: number; failed: number };

/** Um aviso novo com a mesma etiqueta substitui (marca como lidos) os anteriores não lidos das últimas 24 h. */
const COLLAPSE_WINDOW_MS = 24 * 3_600_000;

/** Histórico guardado por 90 dias (limpeza diária). */
export const NOTIFICATION_RETENTION_DAYS = 90;

/**
 * Com o banco perto de encher, os lembretes que o app repete todo dia ficam só por este tempo: são o que mais ocupa
 * espaço e o que menos faz falta. Agenda, suporte, convites, comunicados e avisos do sistema continuam com 90 dias.
 */
export const ROUTINE_RETENTION_DAYS = 30;
const ROUTINE: NotificationCategory[] = ["treino", "alimentacao", "hidratacao", "sono", "habitos", "resumos"];

export async function notify(userId: string, input: NotifyInput, options: { push?: boolean; snooze?: boolean; now?: Date; count?: PushCount } = {}): Promise<NotifyResult> {
  const now = options.now ?? new Date();
  const url = safeAppPath(input.url);
  const tag = input.tag ?? null;
  const dedupeKey = input.dedupeKey.slice(0, 200);
  const [created] = await db
    .insert(notifications)
    .values({ userId, category: input.category ?? categoryOfTag(tag), title: input.title.slice(0, 120), body: input.body.slice(0, 300), url, tag, dedupeKey, createdAt: now })
    .onConflictDoNothing({ target: [notifications.userId, notifications.dedupeKey] })
    .returning({ id: notifications.id });
  let id = created?.id ?? null;
  if (created && tag) {
    await db
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.tag, tag),
          isNull(notifications.readAt),
          ne(notifications.id, created.id),
          gt(notifications.createdAt, new Date(now.getTime() - COLLAPSE_WINDOW_MS)),
        ),
      );
  }
  if (!created) {
    const [existing] = await db
      .select({ id: notifications.id, pushedAt: notifications.pushedAt })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.dedupeKey, dedupeKey)))
      .limit(1);
    id = existing?.id ?? null;
    // Já chegou ao celular antes: nunca repete.
    if (!existing || existing.pushedAt) return { id, created: false, sent: 0, failed: 0 };
  }
  if (!options.push) return { id, created: Boolean(created), sent: 0, failed: 0 };
  const result = await sendPush(userId, { title: input.title, body: input.body, url: id ? openPath(id) : url, tag: tag ?? undefined, snooze: options.snooze }, options.count);
  if (result.sent > 0 && id) await db.update(notifications).set({ pushedAt: now }).where(eq(notifications.id, id));
  return { id, created: Boolean(created), ...result };
}

/** Não lidas (o mesmo valor é reaproveitado pelo layout e pela página na mesma renderização). */
export const countUnread = cache(async (userId: string): Promise<number> => {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return row?.n ?? 0;
});

export type InboxItem = {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  url: string;
  pushed: boolean;
  readAt: Date | null;
  createdAt: Date;
};

export type InboxCursor = { at: Date; id: string };

export function encodeCursor(item: Pick<InboxItem, "createdAt" | "id">): string {
  return `${item.createdAt.getTime()}_${item.id}`;
}

export function decodeCursor(raw: string | null | undefined): InboxCursor | null {
  const m = raw ? /^(\d{10,16})_([0-9a-f-]{36})$/i.exec(raw) : null;
  return m ? { at: new Date(Number(m[1])), id: m[2] } : null;
}

/** Histórico da pessoa, do mais novo para o mais antigo, com filtros e paginação por cursor. */
export async function listNotifications(
  userId: string,
  filter: { unread?: boolean; category?: NotificationCategory | null; before?: InboxCursor | null; limit?: number } = {},
): Promise<{ items: InboxItem[]; next: string | null }> {
  const limit = Math.min(100, Math.max(1, filter.limit ?? 40));
  const where = [eq(notifications.userId, userId)];
  if (filter.unread) where.push(isNull(notifications.readAt));
  if (filter.category) where.push(eq(notifications.category, filter.category));
  if (filter.before) where.push(sql`(${notifications.createdAt}, ${notifications.id}) < (${filter.before.at.toISOString()}::timestamptz, ${filter.before.id}::uuid)`);
  const rows = await db
    .select({
      id: notifications.id,
      category: notifications.category,
      title: notifications.title,
      body: notifications.body,
      url: notifications.url,
      pushedAt: notifications.pushedAt,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
    })
    .from(notifications)
    .where(and(...where))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit).map((r) => ({
    id: r.id,
    category: (r.category as NotificationCategory) ?? "sistema",
    title: r.title,
    body: r.body,
    url: r.url,
    pushed: r.pushedAt !== null,
    readAt: r.readAt,
    createdAt: r.createdAt,
  }));
  return { items, next: rows.length > limit ? encodeCursor(items[items.length - 1]!) : null };
}

/** Quantas notificações (e não lidas) a pessoa tem em cada categoria. */
export async function categorySummary(userId: string): Promise<Array<{ category: NotificationCategory; total: number; unread: number }>> {
  const rows = await db
    .select({
      category: notifications.category,
      total: count(),
      unread: sql<number>`count(*) filter (where ${notifications.readAt} is null)::int`,
    })
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .groupBy(notifications.category);
  return rows.map((r) => ({ category: r.category as NotificationCategory, total: r.total, unread: Number(r.unread) }));
}

export async function setRead(userId: string, id: string, read: boolean): Promise<boolean> {
  const rows = await db
    .update(notifications)
    .set({ readAt: read ? new Date() : null })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .returning({ id: notifications.id });
  return rows.length > 0;
}

export async function markAllRead(userId: string, category?: NotificationCategory | null): Promise<number> {
  const rows = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), category ? eq(notifications.category, category) : undefined))
    .returning({ id: notifications.id });
  return rows.length;
}

/** Abre um aviso: marca como lido e devolve a tela dele (só da própria conta). */
export async function openNotification(userId: string, id: string): Promise<string | null> {
  const [row] = await db
    .update(notifications)
    .set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .returning({ url: notifications.url });
  return row ? safeAppPath(row.url) : null;
}

/**
 * "Adiar" pelo botão do aviso: o service worker manda o link de abertura; aqui ele volta a ser a
 * tela de destino, e o aviso adiado conta como visto (o novo aviso chega mais tarde).
 */
export async function resolveSnoozedUrl(userId: string, url: string): Promise<string> {
  const id = notificationIdFromPath(url);
  if (!id) return url;
  return (await openNotification(userId, id)) ?? "/hoje";
}

/** Preferências de aviso no celular para convites e comunicados (padrão: ligados). */
export async function pushAllowed(userId: string, key: "invites" | "announcements" | "support"): Promise<boolean> {
  const [row] = await db.select({ prefs: profiles.notificationPrefs }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return row?.prefs?.[key] !== false;
}

/**
 * Comunicado da equipe: entra na central de todas as contas do público, numa única consulta.
 * Devolve o id da notificação de cada conta (para o envio ao celular de quem permitir).
 */
export async function recordAnnouncement(a: { id: string; title: string; body: string; plans: string[] }, now = new Date()): Promise<Map<string, string>> {
  if (a.plans.length === 0) return new Map();
  const result = await db.execute<{ id: string; user_id: string }>(sql`
    insert into notifications (user_id, category, title, body, url, tag, dedupe_key, created_at)
    select u.id, 'comunicados', ${protectedValue("notifications.title", a.title.slice(0, 120))}, ${protectedValue("notifications.body", a.body.slice(0, 300))}, '/hoje', 'comunicado', ${`comunicado:${a.id}`}, ${now.toISOString()}::timestamptz
    from users u
    where u.plan in (${sql.join(
      a.plans.map((p) => sql`${p}`),
      sql`, `,
    )})
    on conflict (user_id, dedupe_key) do nothing
    returning id, user_id
  `);
  return new Map(result.rows.map((r) => [r.user_id, r.id]));
}

/** Marca como enviada ao celular uma notificação criada fora de `notify` (comunicados). */
export async function markPushed(id: string, now = new Date()): Promise<void> {
  await db.update(notifications).set({ pushedAt: now }).where(eq(notifications.id, id));
}

/** Limpeza diária: remove o histórico com mais de 90 dias e, para poupar espaço, os lembretes de rotina com mais de 30. */
export async function purgeOldNotifications(now = new Date(), saveSpace = false): Promise<void> {
  const olderThan = (days: number) => lt(notifications.createdAt, new Date(now.getTime() - days * 86_400_000));
  await db.delete(notifications).where(olderThan(NOTIFICATION_RETENTION_DAYS));
  if (saveSpace) await db.delete(notifications).where(and(inArray(notifications.category, ROUTINE), olderThan(ROUTINE_RETENTION_DAYS)));
}
