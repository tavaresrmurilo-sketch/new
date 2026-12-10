import { LogoMark, Wordmark } from "@/components/shell/logo";

const PILLARS = [
  { n: "01", title: "Rotina", text: "Agenda, tarefas, horários de refeição e de sono num só lugar." },
  { n: "02", title: "Academia", text: "Fichas, séries, cargas, descanso e progressão gradual." },
  { n: "03", title: "Alimentação", text: "Sugestões com o que tem em casa, sem dietas restritivas." },
  { n: "04", title: "Evolução", text: "Notas, recordes, competições, metas e índices para 2027." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-backdrop min-h-dvh lg:grid lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden border-r border-line lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="flex items-center gap-3">
          <LogoMark className="size-10" />
          <Wordmark className="text-[22px]" />
        </div>
        <div className="relative">
          <p className="label-caps text-accent-bright">Preparação esportiva</p>
          <p className="num mt-3 text-[148px] font-extrabold leading-[0.82] tracking-[-0.03em] text-fg xl:text-[180px]">
            20
            <span className="text-transparent [-webkit-text-stroke:2px_var(--color-accent)]">27</span>
          </p>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">
            Mais forte, mais organizado e com tudo registrado — do primeiro treino da preparação até as próximas medalhas.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-x-8 gap-y-6">
          {PILLARS.map((p) => (
            <li key={p.n} className="border-t border-line pt-4">
              <span className="num text-sm font-bold text-accent">{p.n}</span>
              <p className="mt-1 text-[15px] font-semibold text-fg">{p.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-dim">{p.text}</p>
            </li>
          ))}
        </ul>
      </section>
      <main className="flex min-h-dvh flex-col justify-center px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))] sm:px-10">
        <div className="mx-auto w-full max-w-[400px]">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <LogoMark className="size-10" />
            <Wordmark className="text-[22px]" />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
