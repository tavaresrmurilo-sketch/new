"use client";

import { Hourglass, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { REPORT_EVERY_MIN, screenTime, TICK_MS } from "@/lib/client/screen-time";
import { formatMinutes } from "@/lib/family/rules";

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
 * Contas de menores: conta o tempo com o app aberto e visível (o servidor guarda só o total do dia) e mostra um aviso
 * gentil quando passa do combinado com o responsável. Não bloqueia nada e pode ser fechado.
 */
export function UsageTracker({ initialMinutes, limit }: { initialMinutes: number; limit: number | null }) {
  const [minutes, setMinutes] = useState(initialMinutes);
  const [currentLimit, setCurrentLimit] = useState(limit);
  const dismissed = useSyncExternalStore(subscribe, isDismissed, () => false);

  useEffect(() => {
    const time = screenTime();
    let total = initialMinutes; // o que o servidor já somou hoje
    let sending = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const send = async () => {
      const ready = time.minutes();
      if (ready === 0 || sending) return;
      sending = true;
      try {
        // `keepalive`: o pedido termina mesmo com a tela já escondida ou fechada.
        const res = await fetch("/api/uso", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ minutes: ready }) });
        if (!res.ok) return;
        time.sent(ready);
        const data = (await res.json()) as { minutes?: number | null; limit?: number | null };
        if (typeof data.minutes !== "number") return;
        total = data.minutes;
        setMinutes(total + time.minutes());
        setCurrentLimit(data.limit ?? null);
      } catch {
        // Sem conexão: estes minutos vão junto na próxima vez.
      } finally {
        sending = false;
      }
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
      time.hide();
      void send();
    };
    const start = () => {
      time.show();
      timer ??= setInterval(() => {
        time.measure();
        setMinutes(total + time.minutes());
        if (time.minutes() >= REPORT_EVERY_MIN) void send();
      }, TICK_MS);
    };
    const onVisibility = () => (document.visibilityState === "visible" ? start() : stop());
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
    // O total inicial só vale na montagem; depois, quem manda é a resposta do servidor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
