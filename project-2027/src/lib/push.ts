import "server-only";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { WebPushError } from "web-push";
import { db } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { vapidConfig } from "@/lib/env";
import { LIMITS } from "@/lib/limits";
import { recordApiUsage } from "@/lib/usage";

/** `snooze`: mostra o botão "Adiar 30 min" (onde o navegador permite ações na notificação). */
export type PushPayload = { title: string; body: string; url?: string; tag?: string; snooze?: boolean };

const MAX_CONSECUTIVE_FAILURES = 20;

export function pushAvailable(): boolean {
  return vapidConfig() !== null;
}

export function vapidPublicKey(): string | null {
  return vapidConfig()?.publicKey ?? null;
}

/** A biblioteca de envio só é carregada quando há o que enviar: quase toda tela passa por este arquivo e não envia nada. */
async function pushService() {
  const cfg = vapidConfig();
  if (!cfg) return null;
  const { sendNotification, setVapidDetails } = await import("./web-push");
  setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
  return { sendNotification };
}

export type SubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };

export async function saveSubscription(session: { userId: string; sessionId: string }, sub: SubscriptionInput, userAgent: string | null, previousEndpoint?: string | null): Promise<void> {
  const { userId, sessionId } = session;
  if (previousEndpoint && previousEndpoint !== sub.endpoint) {
    await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, previousEndpoint), eq(pushSubscriptions.userId, userId)));
  }
  await db
    .insert(pushSubscriptions)
    .values({ userId, sessionId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { userId, sessionId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null, failureCount: 0 },
    });
  // Cada lembrete vai para todos os aparelhos: sem teto, uma conta multiplicaria os envios à vontade.
  const extra = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), ne(pushSubscriptions.endpoint, sub.endpoint)))
    .orderBy(desc(sql`greatest(${pushSubscriptions.createdAt}, ${pushSubscriptions.lastSuccessAt})`))
    .offset(LIMITS.pushDevices - 1);
  if (extra.length > 0) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, extra.map((s) => s.id)));
}

export async function removeSubscription(userId: string, endpoint: string): Promise<void> {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
}

export async function countSubscriptions(userId: string): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  return row?.n ?? 0;
}

export type PushCount = { sent: number; failed: number };

/** Soma os envios no consumo do dia. Quem envia para muita gente junta tudo num `PushCount` e chama no fim. */
export async function recordPushes({ sent, failed }: PushCount): Promise<void> {
  if (sent > 0) await recordApiUsage("push", "enviadas", sent);
  if (failed > 0) await recordApiUsage("push", "falhas", failed);
}

/**
 * Envia a notificação para todos os aparelhos da pessoa. Inscrições expiradas (404/410) são
 * removidas na hora; outras falhas só depois de muitas tentativas seguidas sem sucesso.
 */
export async function sendPush(userId: string, payload: PushPayload, count?: PushCount): Promise<PushCount> {
  if (!pushAvailable()) return { sent: 0, failed: 0 };
  const { id, endpoint, p256dh, auth, failureCount } = pushSubscriptions;
  const subs = await db.select({ id, endpoint, p256dh, auth, failureCount }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  const service = subs.length > 0 ? await pushService() : null;
  if (!service) return { sent: 0, failed: 0 };
  let sent = 0;
  let failed = 0;
  const body = JSON.stringify({ title: payload.title.slice(0, 120), body: payload.body.slice(0, 300), url: payload.url ?? "/hoje", tag: payload.tag, snooze: Boolean(payload.snooze) });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await service.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 3600, urgency: "normal" });
        sent += 1;
        await db.update(pushSubscriptions).set({ failureCount: 0, lastSuccessAt: new Date() }).where(eq(pushSubscriptions.id, s.id));
      } catch (err) {
        failed += 1;
        const status = (err as WebPushError).statusCode;
        // 404/410: inscrição encerrada pelo navegador. Outras falhas contam como temporárias até um limite.
        if (status === 404 || status === 410 || s.failureCount + 1 >= MAX_CONSECUTIVE_FAILURES) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
        } else {
          await db.update(pushSubscriptions).set({ failureCount: s.failureCount + 1 }).where(eq(pushSubscriptions.id, s.id));
        }
      }
    }),
  );
  if (count) {
    count.sent += sent;
    count.failed += failed;
  } else await recordPushes({ sent, failed });
  return { sent, failed };
}
