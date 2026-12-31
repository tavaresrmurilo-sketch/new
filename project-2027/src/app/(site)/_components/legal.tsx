import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";

/** Data dos dois documentos. Troque no dia da publicação de uma versão que mude o texto deles. */
export const LEGAL_UPDATED = "31 de dezembro de 2026";

/** Estrutura das páginas institucionais (termos e privacidade). */
export function LegalPage({ title, updated, intro, children }: { title: string; updated: string; intro: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-5 pb-6 pt-8 sm:px-8 lg:pt-12">
      <p className="eyebrow">Documentos do {APP_NAME}</p>
      <h1 className="title mt-3 text-[34px] leading-[1.08] sm:text-[42px]">{title}</h1>
      <p className="mt-3 text-sm text-dim">Última atualização: {updated}</p>
      <div className="mt-6 text-[15px] leading-relaxed text-muted">{intro}</div>
      <div className="legal mt-8 space-y-8">{children}</div>
    </main>
  );
}

export function LegalSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-line pt-6">
      <h2 className="text-lg font-semibold text-fg">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-muted [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-fg [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
