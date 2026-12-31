import { APP_NAME_IN_TRANSITION, SHOW_FORMER_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";

/** Lembra o nome anterior do app enquanto a mudança é recente; depois, não mostra nada (`SHOW_FORMER_NAME`). */
export function BrandNote({ className }: { className?: string }) {
  if (!SHOW_FORMER_NAME) return null;
  return (
    <p className={cn("num text-[15px] leading-tight text-dim", className)} data-testid="nome-anterior">
      {APP_NAME_IN_TRANSITION}
    </p>
  );
}
