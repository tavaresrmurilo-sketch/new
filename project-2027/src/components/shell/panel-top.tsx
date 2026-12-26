import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";
import { BrandRow } from "./brand-row";

/**
 * Alto dos painéis (administração e família). A marca e o eletrocardiograma duplo rolam com a página, como
 * no app; a faixa com o nome do painel e os atalhos fica presa no alto, abaixo da barra do aparelho.
 */
export function PanelTop({ href, home, label, width, note, actions, children }: { href: string; home: string; label: string; width: string; note?: string | null; actions: ReactNode; children?: ReactNode }) {
  const row = cn("mx-auto u-px-31 sm:px-6", width);
  return (
    <>
      {/* Acima da faixa presa: em repouso, o fundo que ela estende até o topo não cobre a marca. */}
      <header className="relative z-40 pt-[env(safe-area-inset-top)]">
        <div className={cn(row, "u-pt-22 u-pb-6")}>
          <Link href={href} className="block rounded-xl" aria-label={home}>
            <BrandRow />
          </Link>
        </div>
      </header>
      <div className="sticky top-[env(safe-area-inset-top)] z-30 border-b border-line bg-bg before:absolute before:inset-x-0 before:bottom-full before:h-[env(safe-area-inset-top)] before:bg-bg">
        <div className={cn(row, "flex items-center gap-2 pb-1 sm:gap-3")}>
          <span className="num rounded-lg border border-accent-line bg-accent-soft px-2 py-0.5 text-[15px] font-bold text-fg">{label}</span>
          {note && <span className="hidden min-w-0 truncate text-xs text-dim sm:inline">{note}</span>}
          <div className="-mr-2.5 ml-auto flex items-center">{actions}</div>
        </div>
        {children}
      </div>
    </>
  );
}

/** Aparência dos atalhos da faixa ("Voltar ao app", "Sair"). */
export const panelAction = "num inline-flex min-h-11 items-center rounded-xl px-3 text-base font-bold text-go hover:bg-leaf-soft lg:min-h-9";
