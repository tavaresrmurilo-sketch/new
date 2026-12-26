import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";

/** Aparência dos links de voltar: seta e letra verdes, como os outros links do app. */
export const BACK_LINK = "num -ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl pl-1 pr-3 text-base font-bold text-go transition-colors hover:bg-leaf-soft";

/** Link para a tela de cima ("‹ Fichas"), igual em todas as telas. */
export function BackLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn(BACK_LINK, "mb-2", className)}>
      <ChevronLeft className="size-5" aria-hidden /> {children}
    </Link>
  );
}
