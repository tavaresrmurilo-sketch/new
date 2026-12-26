"use client";

import { Hourglass, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatMinutes } from "@/lib/family/rules";

const PING_MS = 60_000;
const DISMISS_EVENT = "p27-uso-aviso";

const dismissKey = () => `p27-uso-aviso:${new Date().toDateString()}`;
function subscribe(callback: () => void) {
  window.addEventListener(DISMISS_EVENT, callback);
  return () => window.removeEventListener(DISMISS_EVENT, callback);
}
const isDismissed = () => {
  try {
    return sessionStorage.getItem(dismissKey()) === "1";
  } catch {
    return false;
  }
};

/**
 * Contas de menores: conta o tempo com o app aberto e visível (um aviso por minuto ao servidor, que
 * guarda só o total do dia) e mostra um aviso gentil quando passa do combinado com o responsável.
 * Não bloqueia nada e pode ser fechado.
 */
export function UsageTracker({ initialMinutes, limit }: { initialMinutes: number; limit: number | null }) {
  const [minutes, setMinutes] = useState(initialMinutes);
  const [currentLimit, setCurrentLimit] = useState(limit);
  const dismissed = useSyncExternalStore(subscribe, isDismissed, () => false);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const ping = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/uso", { method: "POST", credentials: "same-origin" });
        if (!res.ok) return;
        const data = (await res.json()) as { counted?: boolean; minutes?: number | null; limit?: number | null };
        if (data.counted && typeof data.minutes === "number") {
          setMinutes(data.minutes);
          setCurrentLimit(data.limit ?? null);
        }
      } catch {
        // Sem conexão: o minuto simplesmente não é contado.
      }
    };
    const start = () => {
      if (!timer) timer = setInterval(ping, PING_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => (document.visibilityState === "visible" ? start() : stop());
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  if (currentLimit === null || minutes < currentLimit || dismissed) return null;
  return (
    <div role="status" className="mb-5 flex items-center gap-3 rounded-2xl border border-warn-line bg-warn-soft px-4 py-3" data-testid="aviso-tempo">
      <Hourglass className="size-4 shrink-0 text-warn" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-fg">
        Você já usou o app por {formatMinutes(minutes)} hoje, mais que o combinado com seu responsável ({formatMinutes(currentLimit)}). Que tal uma pausa?
      </p>
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => {
          try {
            sessionStorage.setItem(dismissKey(), "1");
          } catch {
            // Navegação privada sem armazenamento: o aviso some só nesta tela.
          }
          window.dispatchEvent(new Event(DISMISS_EVENT));
        }}
        className="flex size-9 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-fg"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
