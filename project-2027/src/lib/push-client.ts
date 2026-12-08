/**
 * Funções de navegador para a inscrição em notificações push, usadas por
 * Ajustes → Notificações e pela sincronização silenciosa ao abrir o app.
 */

export const PUSH_TIMEOUT = "O serviço de notificações do navegador não respondeu. Verifique a internet e tente de novo (no Android, confira se o Chrome está atualizado).";

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);
}

export function keyToBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = `${base64url}${"=".repeat((4 - (base64url.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Push disponível neste navegador (não verifica a permissão). */
export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/**
 * Garante uma inscrição feita com a chave VAPID atual. Se as chaves do servidor mudaram,
 * refaz a inscrição (a permissão já concedida continua valendo) e informa o endereço antigo.
 */
export async function ensureSubscription(reg: ServiceWorkerRegistration, publicKey: string): Promise<{ sub: PushSubscription; previous?: string }> {
  const key = keyToBytes(publicKey);
  const subscribe = () => withTimeout(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), 20_000, PUSH_TIMEOUT);
  const existing = await reg.pushManager.getSubscription();
  if (existing) {
    const current = existing.options.applicationServerKey ? new Uint8Array(existing.options.applicationServerKey) : null;
    const same = current !== null && current.length === key.length && current.every((b, i) => b === key[i]);
    if (same) return { sub: existing };
    await existing.unsubscribe();
    return { sub: await subscribe(), previous: existing.endpoint };
  }
  return { sub: await subscribe() };
}

export async function saveOnServer(subscription: PushSubscription, previousEndpoint?: string): Promise<void> {
  const response = await fetch("/api/push/subscription", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ subscription: subscription.toJSON(), previousEndpoint }),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? "Não foi possível salvar a inscrição.");
  }
}

/**
 * Mantém o servidor em dia com a inscrição deste aparelho: refaz a inscrição se as chaves
 * mudaram e reenvia o endereço (ele pode ter sido removido depois de falhas de entrega).
 * Nunca pede permissão nem ativa as notificações sozinho.
 */
export async function syncExistingSubscription(publicKey: string): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!reg || !sub) return false;
  const fresh = await ensureSubscription(reg, publicKey);
  await saveOnServer(fresh.sub, fresh.previous);
  return true;
}
