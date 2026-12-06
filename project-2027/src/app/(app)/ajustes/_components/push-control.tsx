"use client";

import { Bell, BellOff, BellRing, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-button";
import { Spinner } from "@/components/ui/spinner";
import { sendTestNotification } from "../actions";

type Support = "verificando" | "ok" | "sem_suporte" | "ios_instalar" | "dev";

const noSubscribe = () => () => {};

function detectSupport(): Support {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "ios_instalar";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "sem_suporte";
  if (process.env.NODE_ENV !== "production") return "dev";
  return "ok";
}

function subscribePermission(onChange: () => void) {
  let status: PermissionStatus | null = null;
  let cancelled = false;
  navigator.permissions
    ?.query({ name: "notifications" as PermissionName })
    .then((s) => {
      if (cancelled) return;
      status = s;
      s.addEventListener("change", onChange);
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    status?.removeEventListener("change", onChange);
  };
}

function currentPermission(): NotificationPermission {
  return "Notification" in window ? Notification.permission : "denied";
}

function keyToBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = `${base64url}${"=".repeat((4 - (base64url.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

const PUSH_TIMEOUT = "O serviço de notificações do navegador não respondeu. Verifique a internet e tente de novo (no Android, confira se o Chrome está atualizado).";

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);
}

function friendlyError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return "Permissão negada. Libere as notificações nas configurações do navegador.";
    if (error.name === "AbortError") return PUSH_TIMEOUT;
  }
  return error instanceof Error && error.message ? error.message : "Não foi possível ativar as notificações.";
}

/**
 * Garante uma inscrição feita com a chave VAPID atual. Se as chaves do servidor mudaram,
 * refaz a inscrição (a permissão já concedida continua valendo) e informa o endereço antigo.
 */
async function ensureSubscription(reg: ServiceWorkerRegistration, publicKey: string): Promise<{ sub: PushSubscription; previous?: string }> {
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

async function saveOnServer(subscription: PushSubscription, previousEndpoint?: string): Promise<void> {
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

/** Ativa, testa e desativa as notificações push neste aparelho. */
export function PushControl({ publicKey, deviceCount }: { publicKey: string | null; deviceCount: number }) {
  const router = useRouter();
  const support = useSyncExternalStore(noSubscribe, detectSupport, () => "verificando" as Support);
  const permission = useSyncExternalStore(subscribePermission, currentPermission, () => "default" as NotificationPermission);
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (support !== "ok" || !publicKey) return;
    let cancelled = false;
    (async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (cancelled) return;
      const active = Boolean(reg && sub) && currentPermission() === "granted";
      setSubscribed(active);
      // Mantém o servidor em dia: refaz a inscrição se as chaves mudaram e reenvia o endereço
      // (ele pode ter sido removido depois de falhas de entrega).
      if (active && reg) {
        try {
          const fresh = await ensureSubscription(reg, publicKey);
          await saveOnServer(fresh.sub, fresh.previous);
        } catch {
          // sem rede agora: tenta de novo na próxima visita
        }
      }
    })().catch(() => setSubscribed(false));
    return () => {
      cancelled = true;
    };
  }, [support, publicKey]);

  function enable() {
    if (!publicKey) return;
    startTransition(async () => {
      try {
        const result = await Notification.requestPermission();
        if (result !== "granted") {
          toast.error(result === "denied" ? "Permissão negada. Libere as notificações nas configurações do navegador." : "Permissão não concedida.");
          return;
        }
        const reg = await registration();
        await withTimeout(navigator.serviceWorker.ready, 15_000, "O app ainda está terminando a instalação. Recarregue a página e tente de novo.");
        const { sub, previous } = await ensureSubscription(reg, publicKey);
        await saveOnServer(sub, previous);
        setSubscribed(true);
        toast.success("Notificações ativadas neste aparelho.");
        router.refresh();
      } catch (error) {
        toast.error(friendlyError(error));
      }
    });
  }

  function disable() {
    startTransition(async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          await fetch("/api/push/subscription", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
          await sub.unsubscribe();
        }
        setSubscribed(false);
        toast.success("Notificações desativadas neste aparelho.");
        router.refresh();
      } catch {
        toast.error("Não foi possível desativar agora.");
      }
    });
  }

  const devices = deviceCount === 0 ? "Nenhum aparelho recebendo lembretes." : deviceCount === 1 ? "1 aparelho recebendo lembretes." : `${deviceCount} aparelhos recebendo lembretes.`;

  let body: React.ReactNode;
  if (!publicKey) {
    body = (
      <Status icon={<BellOff className="size-4" />} tone="warn" title="Notificações não configuradas no servidor">
        Gere as chaves com <code className="rounded bg-surface-3 px-1 text-fg">npm run vapid</code> e cadastre <code className="rounded bg-surface-3 px-1 text-fg">VAPID_PUBLIC_KEY</code> e <code className="rounded bg-surface-3 px-1 text-fg">VAPID_PRIVATE_KEY</code> na Vercel (passo a passo no README).
      </Status>
    );
  } else if (support === "verificando") {
    body = <Status icon={<Spinner />} tone="muted" title="Verificando este aparelho…" />;
  } else if (support === "ios_instalar") {
    body = (
      <Status icon={<Smartphone className="size-4" />} tone="warn" title="Instale o app para receber notificações">
        No iPhone, as notificações só funcionam com o app na Tela de Início (iOS 16.4 ou mais novo): toque em Compartilhar → “Adicionar à Tela de Início” e abra o PROJECT 2027 por lá.
      </Status>
    );
  } else if (support === "sem_suporte") {
    body = (
      <Status icon={<BellOff className="size-4" />} tone="warn" title="Este navegador não aceita notificações push">
        Use o Chrome no Android (ou instale o app pela tela inicial) para receber os lembretes.
      </Status>
    );
  } else if (support === "dev") {
    body = (
      <Status icon={<BellOff className="size-4" />} tone="muted" title="Disponível na versão publicada">
        Em desenvolvimento o service worker fica desligado. Rode <code className="rounded bg-surface-3 px-1 text-fg">npm run build && npm start</code> para testar as notificações.
      </Status>
    );
  } else if (permission === "denied") {
    body = (
      <Status icon={<BellOff className="size-4" />} tone="warn" title="Notificações bloqueadas neste navegador">
        Toque no cadeado ao lado do endereço (ou em Configurações do app → Notificações) e permita as notificações do PROJECT 2027. Depois, volte aqui.
      </Status>
    );
  } else if (subscribed) {
    body = (
      <>
        <Status icon={<BellRing className="size-4" />} tone="ok" title="Ativas neste aparelho">
          {devices}
        </Status>
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton action={sendTestNotification} variant="secondary">
            <Bell className="size-3.5" /> Enviar teste
          </ActionButton>
          <Button variant="ghost" size="sm" onClick={disable} disabled={pending}>
            {pending ? <Spinner /> : "Desativar neste aparelho"}
          </Button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <Status icon={<Bell className="size-4" />} tone="muted" title={subscribed === null ? "Verificando inscrição…" : "Desativadas neste aparelho"}>
          {devices}
        </Status>
        <Button className="mt-3" onClick={enable} disabled={pending || subscribed === null}>
          {pending ? <Spinner /> : <BellRing className="size-4" />} Ativar notificações neste aparelho
        </Button>
      </>
    );
  }

  return <div>{body}</div>;
}

function Status({ icon, tone, title, children }: { icon: React.ReactNode; tone: "ok" | "warn" | "muted"; title: string; children?: React.ReactNode }) {
  const color = tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : "text-muted";
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4">
      <span className={`mt-0.5 shrink-0 ${color}`}>{icon}</span>
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-fg">{title}</p>
        {children && <p className="mt-0.5 leading-relaxed text-muted">{children}</p>}
      </div>
    </div>
  );
}
