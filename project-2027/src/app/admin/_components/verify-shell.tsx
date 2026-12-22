import { LogoMark, Wordmark } from "@/components/shell/logo";

/** Moldura das telas de verificação (fora do painel: a pessoa ainda não provou quem é). */
export function VerifyShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="app-backdrop flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center gap-3">
          <LogoMark id="logo-2fa" className="size-10" />
          <Wordmark className="text-[22px]" />
        </div>
        <h1 className="num text-[30px] font-bold uppercase leading-none tracking-tight">{title}</h1>
        {children}
      </div>
    </main>
  );
}
