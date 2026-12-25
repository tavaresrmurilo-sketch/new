import { BrandRow } from "@/components/shell/brand-row";

/** Moldura das telas de ativação e verificação (fora do painel: a pessoa ainda não provou quem é). */
export function VerifyShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="bg-bg flex min-h-dvh flex-col px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-8">
      <BrandRow id="verificacao" />
      <div className="mx-auto my-auto w-full max-w-md space-y-5 pt-8">
        <h1 className="title text-[28px] leading-[1.08]">{title}</h1>
        {children}
      </div>
    </main>
  );
}
