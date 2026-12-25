import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { DoubleEcg } from "./ecg";
import { LogoMark, Wordmark } from "./logo";

/**
 * Alto dos painéis (administração e família). A marca e o eletrocardiograma duplo rolam com a página, como
 * no app; a faixa com o nome do painel e os atalhos fica presa no alto, abaixo da barra do aparelho.
 */
export function PanelTop({ id, href, home, label, width, note, actions, children }: { id: string; href: string; home: string; label: string; width: string; note?: string | null; actions: ReactNode; children?: ReactNode }) {
  const row = cn("mx-auto flex items-center px-4 sm:px-6", width);
  return (
    <>
      {/* Acima da faixa presa: em repouso, o fundo que ela estende até o topo não cobre a marca. */}
      <header className="relative z-40 pt-[env(safe-area-inset-top)]">
        <div className={cn(row, "h-15 justify-between gap-3 lg:h-20")}>
          <Link href={href} className="-ml-1 flex min-h-11 items-center gap-2 rounded-xl px-1" aria-label={home}>
            <LogoMark id={`logo-${id}`} className="size-8" />
            <Wordmark />
          </Link>
          <DoubleEcg id={`ecg-${id}`} className="-mr-1 max-[359px]:h-8 max-[359px]:w-[92px] lg:h-14 lg:w-[161px]" />
        </div>
      </header>
      <div className="sticky top-[env(safe-area-inset-top)] z-30 border-b border-line bg-bg/85 backdrop-blur-md before:absolute before:inset-x-0 before:bottom-full before:h-[env(safe-area-inset-top)] before:bg-bg">
        <div className={cn(row, "gap-2 pb-1.5 sm:gap-3")}>
          <span className="rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-accent-bright">{label}</span>
          {note && <span className="hidden min-w-0 truncate text-xs text-dim sm:inline">{note}</span>}
          <div className="-mr-3 ml-auto flex items-center">{actions}</div>
        </div>
        {children}
      </div>
    </>
  );
}

/** Aparência dos atalhos da faixa ("Voltar ao app", "Sair"). */
export const panelAction = "inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-muted hover:text-fg lg:min-h-9";
