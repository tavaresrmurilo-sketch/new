import type { ReactNode } from "react";

/** Estrutura das páginas institucionais (termos e privacidade). */
export function LegalPage({ title, updated, intro, children }: { title: string; updated: string; intro: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-5 pb-6 pt-8 sm:px-8 lg:pt-12">
      <p className="label-caps text-accent-bright">PROJECT 2027</p>
      <h1 className="num mt-3 text-[40px] font-extrabold uppercase leading-[0.95] tracking-tight sm:text-5xl">{title}</h1>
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
