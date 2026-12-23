"use client";

import { useEffect } from "react";
import { syncExistingSubscription } from "@/lib/push-client";

const STORAGE_KEY = "p27-push-sync";

/**
 * Ao abrir o app (uma vez por dia por aparelho, e a cada novo login), confirma a inscrição de
 * notificações já ativada neste aparelho. Assim os lembretes voltam sozinhos se o servidor descartou
 * a inscrição (falhas de entrega ou saída da conta) ou se as chaves VAPID foram trocadas.
 */
export function PushSync({ publicKey, session }: { publicKey: string | null; session: string }) {
  useEffect(() => {
    if (!publicKey || process.env.NODE_ENV !== "production") return;
    const mark = `${new Date().toISOString().slice(0, 10)}:${publicKey}:${session}`;
    try {
      if (localStorage.getItem(STORAGE_KEY) === mark) return;
    } catch {
      // armazenamento indisponível: sincroniza mesmo assim
    }
    const timer = setTimeout(() => {
      syncExistingSubscription(publicKey)
        .then((synced) => {
          if (!synced) return;
          try {
            localStorage.setItem(STORAGE_KEY, mark);
          } catch {
            // sem armazenamento: tenta de novo na próxima abertura
          }
        })
        .catch(() => {
          // sem rede agora: tenta de novo na próxima abertura
        });
    }, 3000);
    return () => clearTimeout(timer);
  }, [publicKey, session]);
  return null;
}
