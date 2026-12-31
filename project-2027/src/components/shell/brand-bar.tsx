import Link from "@/components/ui/link";
import { APP_NAME } from "@/lib/brand";
import { DoubleEcg } from "./ecg";
import { BrandLockup } from "./logo";

/**
 * Alto de todas as telas do app: a marca à esquerda (no computador ela já está na barra lateral) e o
 * eletrocardiograma duplo à direita. Rola junto com a página, sem ocupar a tela.
 */
export function BrandBar() {
  return (
    <div className="u-mb-36 u-pl-6 u-pr-5 flex items-start justify-between lg:pointer-events-none lg:absolute lg:right-10 lg:top-9 lg:m-0 lg:p-0 lg:[--u:0.62px]" data-brand-bar>
      <Link href="/hoje" className="rounded-xl lg:hidden" aria-label={`${APP_NAME}, ir para Hoje`}>
        <BrandLockup />
      </Link>
      <DoubleEcg className="u-mt-8" />
    </div>
  );
}
