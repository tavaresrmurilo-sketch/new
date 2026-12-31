import type { Metadata } from "next";
import { LinkButton } from "@/components/ui/button";
import { BrandNote } from "@/components/shell/brand-note";
import { BrandLockup, LogoMark } from "@/components/shell/logo";
import Link from "@/components/ui/link";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { robots: { index: true, follow: true } };

/** Páginas públicas (apresentação, termos e privacidade): sem login. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-bg min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 pb-4 pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-8">
        <Link href="/" className="rounded-xl" aria-label={`${APP_NAME} — início`}>
          <BrandLockup className="max-[379px]:hidden" />
          <LogoMark className="size-10 min-[380px]:hidden" />
        </Link>
        <nav className="hidden items-center gap-1 md:flex" aria-label="Seções">
          {[
            ["/#recursos", "Recursos"],
            ["/#seguranca", "Segurança"],
            ["/#instalar", "Instalar"],
            ["/#perguntas", "Dúvidas"],
          ].map(([href, label]) => (
            <Link key={href} href={href!} className="num rounded-xl px-3 py-2 text-[17px] text-fg transition-colors hover:bg-surface-2">
              {label}
            </Link>
          ))}
        </nav>
        <nav className="flex items-center gap-2 max-[429px]:gap-1" aria-label="Conta">
          <LinkButton href="/entrar" variant="ghost" size="sm" className="max-[429px]:px-2">
            Entrar
          </LinkButton>
          <LinkButton href="/cadastro" size="sm" data-cta="cabecalho">
            Criar conta
          </LinkButton>
        </nav>
      </header>
      <BrandNote className="mx-auto max-w-6xl px-5 pb-2 sm:px-8" />
      {children}
      <footer className="mx-auto mt-16 max-w-6xl border-t border-line px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-8 text-sm text-dim sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {APP_NAME} · Saúde, alimentação, movimento e hábitos.</p>
          <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Institucional">
            <Link href="/termos" className="hover:text-fg">
              Termos de Uso
            </Link>
            <Link href="/privacidade" className="hover:text-fg">
              Política de Privacidade
            </Link>
            <Link href="/#perguntas" className="hover:text-fg">
              Perguntas frequentes
            </Link>
            <Link href="/cadastro" className="hover:text-fg" data-cta="rodape">
              Criar conta
            </Link>
          </nav>
        </div>
        <p className="mt-4 max-w-3xl text-xs leading-relaxed">
          O {APP_NAME} oferece orientações gerais de bem-estar e não substitui médicos, nutricionistas, psicólogos ou profissionais de educação física. Em caso de
          dor, sintomas ou condições de saúde, procure um profissional. Emergências: SAMU 192.
        </p>
      </footer>
    </div>
  );
}
