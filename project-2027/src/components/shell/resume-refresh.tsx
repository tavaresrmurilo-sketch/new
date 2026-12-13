"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const STALE_AFTER_MS = 5 * 60_000;

/**
 * Ao desbloquear o celular ou voltar para o app depois de alguns minutos (ou em outro dia), a
 * tela atual é atualizada sem recarregar a página — assim o painel da manhã não mostra o dia anterior.
 */
export function ResumeRefresh() {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt: number | null = null;
    let hiddenDay = "";
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        hiddenDay = new Date().toDateString();
        return;
      }
      if (hiddenAt === null) return;
      const away = Date.now() - hiddenAt;
      hiddenAt = null;
      if (away > STALE_AFTER_MS || new Date().toDateString() !== hiddenDay) router.refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [router]);
  return null;
}
