"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";
import { announceNavigation } from "@/components/shell/navigation";

type LinkProps = Omit<ComponentProps<typeof NextLink>, "href"> & { href: string };

/**
 * O link do app. Igual ao do Next, com duas diferenças:
 *
 * - não busca nada sozinho. O padrão do Next é buscar em segundo plano cada link que aparece na tela, e de novo
 *   depois de cada registro: eram mais de dez pedidos ao servidor por tela aberta. As telas mais usadas são
 *   carregadas antes, com os dados, por smart-preload.tsx;
 * - avisa o app de que uma tela nova foi pedida (navigation.tsx), para a resposta ao toque ser imediata.
 *
 * O ESLint não deixa usar `next/link` direto em outro lugar.
 */
export default function Link({ prefetch = false, onNavigate, ...props }: LinkProps) {
  return (
    <NextLink
      {...props}
      prefetch={prefetch}
      onNavigate={(event) => {
        let cancelled = false;
        onNavigate?.({
          preventDefault: () => {
            cancelled = true;
            event.preventDefault();
          },
        });
        if (!cancelled) announceNavigation(props.href);
      }}
    />
  );
}
