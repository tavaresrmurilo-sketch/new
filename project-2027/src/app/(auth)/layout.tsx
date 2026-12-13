import { OriginTracker } from "@/components/features/origin-tracker";
import { LogoMark, Wordmark } from "@/components/shell/logo";

const PILLARS = [
  { n: "01", title: "Alimentação", text: "Plano da semana, receitas saudáveis, lista de compras e hidratação." },
  { n: "02", title: "Treinos", text: "Academia, casa, aeróbico e alongamento, do iniciante ao avançado." },
  { n: "03", title: "Lembretes", text: "Água, refeições, treino, sono e hábitos na hora certa." },
  { n: "04", title: "Evolução", text: "Hábitos, metas, recordes e progresso semana a semana." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-backdrop min-h-dvh lg:grid lg:grid-cols-[1.1fr_1fr]">
      <OriginTracker />
      <section className="relative hidden overflow-hidden border-r border-line lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="flex items-center gap-3">
          <LogoMark className="size-10" id="logo-side" />
          <Wordmark className="text-[22px]" />
        </div>
        <div className="relative">
          <p className="label-caps text-accent-bright">Saúde, movimento e hábitos</p>
          <p className="num mt-3 text-[148px] font-extrabold leading-[0.82] tracking-[-0.03em] text-fg xl:text-[180px]">
            20
            <span className="text-transparent [-webkit-text-stroke:2px_var(--color-accent-bright)]">27</span>
          </p>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">
            Mais saúde, energia e constância — com alimentação, treinos e hábitos organizados no seu ritmo.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-x-8 gap-y-6">
          {PILLARS.map((p) => (
            <li key={p.n} className="border-t border-line pt-4">
              <span className="num text-sm font-bold text-accent-bright">{p.n}</span>
              <p className="mt-1 text-[15px] font-semibold text-fg">{p.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-dim">{p.text}</p>
            </li>
          ))}
        </ul>
      </section>
      <main className="flex min-h-dvh flex-col justify-center px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))] sm:px-10">
        <div className="mx-auto w-full max-w-[400px]">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <LogoMark className="size-10" id="logo-main" />
            <Wordmark className="text-[22px]" />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
