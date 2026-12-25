import Link from "next/link";
import { DoubleEcg } from "./ecg";
import { LogoMark, Wordmark } from "./logo";

/**
 * Alto de todas as telas do app: a marca à esquerda (no computador ela já está na barra lateral) e o
 * eletrocardiograma duplo à direita. Rola junto com a página, sem ocupar a tela.
 */
export function BrandBar() {
  return (
    <div className="mb-4 flex h-11 items-center justify-between gap-3 lg:pointer-events-none lg:absolute lg:right-10 lg:top-8 lg:mb-0" data-brand-bar>
      <Link href="/hoje" className="-ml-1 flex min-h-11 items-center gap-2 rounded-xl px-1 lg:hidden" aria-label="PROJECT 2027, ir para Hoje">
        <LogoMark id="logo-topo" className="size-8" />
        <Wordmark />
      </Link>
      <DoubleEcg id="ecg-topo" className="-mr-1 max-[359px]:h-8 max-[359px]:w-[92px] lg:h-14 lg:w-[161px]" />
    </div>
  );
}
