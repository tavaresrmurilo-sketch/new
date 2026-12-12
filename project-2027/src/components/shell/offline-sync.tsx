"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { flushWaterQueue } from "@/lib/client/water-queue";

/** Ao abrir o app e quando a conexão volta, reenvia os registros de água feitos offline. */
export function OfflineSync() {
  useEffect(() => {
    let running = false;
    const flush = async () => {
      if (running || !navigator.onLine) return;
      running = true;
      try {
        const sent = await flushWaterQueue();
        if (sent > 0) toast.success(sent === 1 ? "1 registro de água feito offline foi sincronizado." : `${sent} registros de água feitos offline foram sincronizados.`);
      } finally {
        running = false;
      }
    };
    const t = setTimeout(flush, 1500);
    window.addEventListener("online", flush);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", flush);
    };
  }, []);
  return null;
}
