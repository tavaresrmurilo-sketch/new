import type { ReactNode } from "react";
import { BrandBar } from "./brand-bar";

/**
 * A moldura de toda tela do app: a barra lateral (computador), a marca no alto, o conteúdo e a barra inferior
 * (celular). Usada pelo layout e pela estrutura de abertura que fica guardada no aparelho
 * (scripts/gerar-abertura.tsx): sendo a mesma, nada muda de lugar quando a tela de verdade entra.
 */
export function AppFrame({ sidebar, bottom, messages, children }: { sidebar: ReactNode; bottom: ReactNode; messages?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg">
      {sidebar}
      <div className="lg:pl-[248px]">
        <main className="relative mx-auto w-full max-w-[1180px] px-(--page-x) pb-[calc(var(--nav-h)+4rem+env(safe-area-inset-bottom))] pt-[calc(22*var(--u)+env(safe-area-inset-top))] lg:pb-16 lg:pt-10">
          <BrandBar />
          {children}
        </main>
        {messages}
      </div>
      {bottom}
    </div>
  );
}
