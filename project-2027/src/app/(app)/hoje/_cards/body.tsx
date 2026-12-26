import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/*
 * O que vai dentro de um cartão aberto da rotina, como na referência: um título em negrito, uma linha de
 * detalhes e as ações (botão verde e links).
 */

export function BodyTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("title u-px-4 u-text-51 break-words leading-[1.06]", className)}>{children}</p>;
}

export function BodyLine({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("num u-mt-5 u-px-4 u-text-39 break-words leading-[1.12] text-fg", className)}>{children}</p>;
}

/** Texto livre (observações da pessoa, orientação), um pouco menor e com as linhas mais abertas. */
export function BodyNote({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("num u-mt-16 u-px-4 u-text-38 whitespace-pre-line break-words leading-snug text-muted", className)}>{children}</p>;
}

/** Linha das ações principais: o botão verde e o link ao lado. */
export function BodyActions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("u-mt-30 flex flex-wrap items-center gap-x-[calc(50*var(--u))] gap-y-[calc(30*var(--u))]", className)}>{children}</div>;
}

/** As outras ações do cartão, em links menores. */
export function BodyLinks({ children }: { children: ReactNode }) {
  return <div className="u-mt-28 u-pl-4 flex flex-wrap items-center gap-x-6 gap-y-3">{children}</div>;
}

/** "5 exercícios • 15 séries": só o que existe, com o ponto da referência no meio. */
export const facts = (...parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(" • ");
