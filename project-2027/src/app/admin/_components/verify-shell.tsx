import { BrandRow } from "@/components/shell/brand-row";

/** Moldura das telas de verificação (fora do painel: a pessoa ainda não provou quem é). */
export function VerifyShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="bg-bg flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-md space-y-5">
        <BrandRow id="2fa" />
        <h1 className="title text-[28px] leading-[1.08]">{title}</h1>
        {children}
      </div>
    </main>
  );
}
