"use client";

import { createContext, useContext, useEffect, useState, useTransition, type ReactNode } from "react";

let announce: ((href: string) => void) | null = null;

/**
 * Uma tela nova foi pedida. Chamado pelos links do app (ui/link.tsx) e, antes de `router.push`, por quem navega
 * sem link. Fora do app (página inicial, entrar) não faz nada.
 */
export function announceNavigation(href: string): void {
  announce?.(href);
}

const DestinationContext = createContext<string | null>(null);

/** O caminho da tela que está a caminho, ou null. Serve para as barras e abas responderem já ao toque. */
export function useDestination(): string | null {
  return useContext(DestinationContext);
}

/** Acompanha a troca de telas: do toque no link até a tela nova aparecer (ou o pedido falhar). */
export function NavigationProvider({ children }: { children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  const [destination, setDestination] = useState<string | null>(null);
  useEffect(() => {
    announce = (href) => {
      const path = new URL(href, window.location.href).pathname;
      if (path === window.location.pathname) return;
      // A animação de entrada das telas (template.tsx) vale para as trocas, não para a abertura do app.
      document.documentElement.dataset.navegou = "";
      setDestination(path);
      // A troca de tela do Next é uma transição que começa neste mesmo toque: o React termina as duas juntas,
      // chegando a tela, vindo um redirecionamento ou dando erro.
      startTransition(() => undefined);
    };
    return () => {
      announce = null;
    };
  }, []);
  return <DestinationContext value={pending ? destination : null}>{children}</DestinationContext>;
}
