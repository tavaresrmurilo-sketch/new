import { cn } from "@/lib/cn";

/**
 * Escolha em forma de etiqueta (filtros, grupos, dias). A escolhida tem o mesmo desenho do botão dos pontos:
 * fundo azul-claro, contorno azul e letra no azul da marca.
 */
export function chipClasses(active: boolean, className?: string) {
  return cn(
    "num inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-base leading-none transition-colors",
    active ? CHIP_ON : "border-line bg-surface text-fg hover:bg-surface-2",
    className,
  );
}

/** Só as cores da opção escolhida, para o que tem outra forma (dias do calendário, passos). */
export const CHIP_ON = "border-accent-line bg-accent-soft font-bold text-accent-bright";
