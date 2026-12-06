"use client";

import { useEffect } from "react";
import { syncExistingSubscription } from "@/lib/push-client";

const STORAGE_KEY = "p27-push-sync";

/**
 * Ao abrir o app (uma vez por dia por aparelho), confirma a inscrição de notificações
 * já ativada neste aparelho. Assim os lembretes voltam sozinhos se o servidor descartou
 * a inscrição depois de falhas ou se as chaves VAPID foram trocadas.
 */
export function PushSync({ publicKey }: { publicKey: string | null }) {
  useEffect(() => {
    if (!publicKey || process.env.NODE_ENV !== "production") return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem(STORAGE_KEY) === `${today}:${publicKey}`) return;
    } catch {
      // armazenamento indisponível: sincroniza mesmo assim
    }
    const timer = setTimeout(() => {
      syncExistingSubscription(publicKey)
        .then((synced) => {
          if (!synced) return;
          try {
            localStorage.setItem(STORAGE_KEY, `${today}:${publicKey}`);
          } catch {
            // sem armazenamento: tenta de novo na próxima abertura
          }
        })
        .catch(() => {
          // sem rede agora: tenta de novo na próxima abertura
        });
    }, 3000);
    return () => clearTimeout(timer);
  }, [publicKey]);
  return null;
}
