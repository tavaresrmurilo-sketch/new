"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { forgetHabits } from "@/lib/client/next-screen";
import { forgetOpening, rememberOpening } from "@/lib/client/opening";
import type { ThemeChoice } from "@/lib/theme";

/** Muda quando a moldura do app muda (next.config.ts). */
const VERSION = process.env.NEXT_PUBLIC_ABERTURA;

/** Com a conta conectada: guarda no aparelho a estrutura que aparece na hora na próxima vez que o app for aberto. */
export function OpeningMemory({ theme }: { theme: ThemeChoice }) {
  const pathname = usePathname();
  useEffect(() => {
    if (!VERSION || !("caches" in window)) return;
    // Depois da tela pronta, e logo: vale também para quem abre o app só para dar uma olhada.
    const timer = setTimeout(() => void rememberOpening(pathname, theme, VERSION).catch(() => undefined), 500);
    return () => clearTimeout(timer);
  }, [pathname, theme]);
  return null;
}

/** Nas telas de entrada: sem conta conectada, o app não abre mais com a moldura de dentro. */
export function OpeningForget() {
  useEffect(() => {
    forgetHabits();
    if ("caches" in window) void forgetOpening().catch(() => undefined);
  }, []);
  return null;
}
