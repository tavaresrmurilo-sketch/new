import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Título de cada parte da tela Hoje ("Monitoramento diário", "Minha rotina"), nas medidas da referência. */
export function HomeTitle({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <h2 id={id} className={cn("title u-px-7 u-text-59 u-leading-60", className)}>
      {children}
    </h2>
  );
}
