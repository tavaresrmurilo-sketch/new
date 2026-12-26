"use client";

import { useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { undoLastWater } from "@/app/(app)/recuperacao/actions";
import { decimalText } from "@/lib/number";
import { haptic } from "./timer";
import { queuedOfflineMl, registerWater, subscribeWaterQueue } from "./water-queue";

export const liters = (ml: number) => decimalText(ml / 1000, 2);

/**
 * Água do dia: total na hora (com o que espera a conexão), registro em um toque e desfazer. Com `undoToast`,
 * cada registro mostra o total do dia e um "Desfazer", para telas em que o número não está à vista.
 */
export function useWater(total: number, goal: number, { undoToast = false }: { undoToast?: boolean } = {}) {
  const [pending, startTransition] = useTransition();
  const [optimistic, add] = useOptimistic(total, (state: number, amount: number) => Math.max(0, state + amount));
  // Água registrada sem internet: já aparece no total enquanto espera para ser enviada.
  const queued = useSyncExternalStore(
    subscribeWaterQueue,
    () => queuedOfflineMl(),
    () => 0,
  );
  const value = optimistic + queued;
  // "+200 ml" que sobe a cada registro (some sozinho; sem animação com "reduzir movimento").
  const [burst, setBurst] = useState<{ id: number; ml: number } | null>(null);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const burstSeq = useRef(0);

  function celebrate(amount: number) {
    haptic(12);
    burstSeq.current += 1;
    const id = burstSeq.current;
    setBurst({ id, ml: amount });
    if (burstTimer.current) clearTimeout(burstTimer.current);
    burstTimer.current = setTimeout(() => setBurst((b) => (b?.id === id ? null : b)), 1100);
    if (goal > 0 && value < goal && value + amount >= goal) toast.success("Meta de água do dia batida!");
  }

  function register(amount: number) {
    celebrate(amount);
    // Sem internet, o registro vai direto para a fila do aparelho (que já entra no total exibido).
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      void registerWater(amount).then((result) => (result.ok ? toast(result.message) : toast.error(result.error)));
      return;
    }
    startTransition(async () => {
      add(amount);
      const result = await registerWater(amount);
      if (!result.ok) toast.error(result.error);
      else if (result.queued) toast(result.message);
      else if (undoToast) toast.success(`${amount} ml de água registrados`, { id: "agua", description: `${liters(value + amount)} de ${liters(goal)} L hoje`, action: { label: "Desfazer", onClick: undo } });
    });
  }

  function undo() {
    startTransition(async () => {
      const result = await undoLastWater();
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  /** Já registrada por outro caminho (voz): só atualiza o que está na tela. */
  function registered(amount: number) {
    celebrate(amount);
    startTransition(() => add(amount));
  }

  return { value, ratio: goal > 0 ? value / goal : 0, queued, pending, burst, register, registered, undo };
}
