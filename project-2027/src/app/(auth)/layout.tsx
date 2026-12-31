import { OriginTracker } from "@/components/features/origin-tracker";
import { BrandNote } from "@/components/shell/brand-note";
import { BrandRow } from "@/components/shell/brand-row";
import { LogoMark } from "@/components/shell/logo";
import { OpeningForget } from "@/components/shell/opening-memory";

const PILLARS = [
  { title: "Alimentação", text: "Plano da semana, receitas saudáveis, lista de compras e hidratação." },
  { title: "Treinos", text: "Academia, casa, aeróbico e alongamento, do iniciante ao avançado." },
  { title: "Lembretes", text: "Água, refeições, treino, sono e hábitos na hora certa." },
  { title: "Evolução", text: "Hábitos, metas, recordes e progresso semana a semana." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-bg min-h-dvh lg:grid lg:grid-cols-[1.1fr_1fr]">
      <OriginTracker />
      <OpeningForget />
      <section className="hidden border-r border-line lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div>
          <BrandRow className="[--u:0.54px]" />
          <BrandNote className="mt-3" />
        </div>
        <div>
          <LogoMark className="size-36 xl:size-44" />
          <p className="title mt-6 max-w-md text-[44px] leading-[1.06] xl:text-[52px]">
            Sua melhor versão <span className="text-brand">começa hoje.</span>
          </p>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-muted">Alimentação, treinos, sono e hábitos organizados no seu ritmo.</p>
        </div>
        <ul className="grid grid-cols-2 gap-x-8 gap-y-6">
          {PILLARS.map((p) => (
            <li key={p.title} className="border-t border-line pt-4">
              <p className="text-[15px] font-semibold text-fg">{p.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-dim">{p.text}</p>
            </li>
          ))}
        </ul>
      </section>
      {/* A marca e o eletrocardiograma ficam no alto da tela; o conteúdo, no meio do espaço que sobra. */}
      <main className="flex min-h-dvh flex-col px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(22*var(--u)+env(safe-area-inset-top))] sm:px-10 lg:pt-10">
        <BrandRow className="u-px-31 -mx-5 sm:mx-0 sm:px-0 lg:hidden" />
        <BrandNote className="mt-2 lg:hidden" />
        <div className="mx-auto my-auto w-full max-w-[400px] pt-9 lg:pt-0">{children}</div>
      </main>
    </div>
  );
}
