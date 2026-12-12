import { Bell, CalendarDays, ChefHat, Dumbbell, HeartPulse, LineChart, Lock, ShieldCheck, Smartphone, Sparkles, UserRound } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DailyProgressView } from "@/components/features/daily-progress";
import { LinkButton } from "@/components/ui/button";
import { getSession } from "@/lib/auth/session";
import { computeDailyProgress } from "@/lib/daily-progress";

export const metadata: Metadata = {
  title: { absolute: "PROJECT 2027 · Saúde, alimentação, treinos e hábitos" },
  description:
    "Planeje refeições, treine no seu nível — na academia, em casa ou ao ar livre —, receba lembretes na hora certa e acompanhe sua evolução. Grátis.",
};

const FEATURES = [
  {
    icon: ChefHat,
    title: "Alimentação",
    text: "Plano da semana em um toque, receitas saudáveis, registro de refeições, lista de compras automática e controle de hidratação — respeitando suas preferências e restrições.",
  },
  {
    icon: Dumbbell,
    title: "Treinos",
    text: "Planos prontos para iniciante, intermediário e avançado: academia, treino em casa, aeróbico, alongamento e mobilidade. Registre séries, repetições e cargas.",
  },
  {
    icon: Bell,
    title: "Lembretes inteligentes",
    text: "Água, refeições, treino, alongamento, sono e hábitos na hora certa, mesmo com o app fechado. Você escolhe o que recebe e quando.",
  },
  {
    icon: CalendarDays,
    title: "Painel do dia",
    text: "Progresso de hoje, meta de hidratação, próximo treino, próxima refeição, hábitos concluídos e o calendário da semana em uma tela.",
  },
  {
    icon: LineChart,
    title: "Evolução",
    text: "Constância semana a semana, metas, recordes pessoais, força calculada dos seus treinos e um relatório semanal claro.",
  },
  {
    icon: Sparkles,
    title: "Assistente",
    text: "Tire dúvidas sobre alimentação, exercícios e rotina e peça ajuda para organizar o dia. Ele só cria ou altera algo depois que você confirma.",
  },
];

const PRINCIPLES = [
  { icon: UserRound, title: "Do seu jeito", text: "A configuração inicial considera objetivos, idade, rotina, local de treino e preferências alimentares." },
  {
    icon: HeartPulse,
    title: "Recomendações por idade",
    text: "Para menores de 18 anos, nada de dietas restritivas, contagem de calorias ou metas de emagrecimento. Sono e treinos seguem referências da faixa etária.",
  },
  { icon: Lock, title: "Seus dados são seus", text: "Cada conta é isolada. Exporte tudo ou apague a conta quando quiser. Sem anúncios e sem venda de dados." },
  {
    icon: ShieldCheck,
    title: "Segurança no cadastro",
    text: "Senhas protegidas com scrypt, sessões seguras e proteção contra cadastros automáticos e tentativas abusivas.",
  },
];

/** Exemplo ilustrativo do painel (valores fictícios, só para mostrar a tela). */
const SAMPLE = computeDailyProgress({ waterMl: 1500, waterGoalMl: 2000, habitsDone: 3, habitsTarget: 4, mealsDone: 3, mealsPlanned: 5, workout: "feito" });

export default async function LandingPage() {
  if (await getSession()) redirect("/hoje");
  return (
    <main>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-10 pt-8 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:pt-16">
        <div>
          <p className="label-caps text-accent-bright">Saúde · Alimentação · Movimento · Hábitos</p>
          <h1 className="num mt-4 text-[44px] font-extrabold uppercase leading-[0.9] tracking-tight sm:text-6xl lg:text-7xl">
            Sua rotina saudável, <span className="text-brand">organizada</span> do seu jeito
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
            Planeje refeições, treine no seu nível — na academia, em casa ou ao ar livre —, receba lembretes na hora certa e acompanhe sua evolução. Tudo em um app
            gratuito, que funciona no navegador e pode ser instalado no celular.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href="/cadastro" size="lg">
              Criar conta grátis
            </LinkButton>
            <LinkButton href="/entrar" variant="secondary" size="lg">
              Já tenho conta
            </LinkButton>
          </div>
          <p className="mt-4 text-xs text-dim">A partir de 13 anos. Menores de 18 precisam da ciência e da concordância do responsável legal.</p>
        </div>

        <figure className="card-sheen relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface p-5 shadow-[0_40px_120px_-60px_rgb(16_185_170/0.6)] sm:p-6">
          <div className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-accent/15 blur-3xl" aria-hidden />
          <figcaption className="label-caps flex items-center justify-between">
            <span>Progresso de hoje</span>
            <span className="rounded-full border border-line px-2 py-0.5 text-[10px] normal-case tracking-normal text-dim">exemplo</span>
          </figcaption>
          <div className="mt-5">
            <DailyProgressView progress={SAMPLE} />
          </div>
        </figure>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8" aria-labelledby="recursos">
        <h2 id="recursos" className="num text-3xl font-bold uppercase tracking-tight sm:text-4xl">
          Tudo o que a sua rotina precisa
        </h2>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <li key={f.title} className="card-sheen rounded-[var(--radius-card)] border border-line bg-surface p-5">
              <span className="flex size-10 items-center justify-center rounded-2xl bg-accent-soft text-accent-bright">
                <f.icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-4 text-[17px] font-semibold text-fg">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8" aria-labelledby="principios">
        <h2 id="principios" className="num text-3xl font-bold uppercase tracking-tight sm:text-4xl">
          Feito com responsabilidade
        </h2>
        <ul className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {PRINCIPLES.map((p) => (
            <li key={p.title} className="flex gap-4 border-t border-line pt-5">
              <p.icon className="mt-0.5 size-5 shrink-0 text-accent-bright" aria-hidden />
              <div>
                <h3 className="text-[15px] font-semibold text-fg">{p.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8" aria-labelledby="instalar">
        <div className="card-sheen relative overflow-hidden rounded-[var(--radius-card)] border border-accent-line bg-surface p-6 sm:p-8">
          <div className="pointer-events-none absolute -right-20 -top-28 size-80 rounded-full bg-accent/12 blur-3xl" aria-hidden />
          <div className="flex items-start gap-4">
            <Smartphone className="mt-1 size-6 shrink-0 text-accent-bright" aria-hidden />
            <div>
              <h2 id="instalar" className="num text-2xl font-bold uppercase tracking-tight sm:text-3xl">
                Instale no celular
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                <span className="font-semibold text-fg">iPhone:</span> abra no Safari, toque em Compartilhar e em “Adicionar à Tela de Início”.{" "}
                <span className="font-semibold text-fg">Android:</span> abra no Chrome e toque em “Instalar app”. Depois, ative os lembretes em Ajustes.
              </p>
              <LinkButton href="/cadastro" className="mt-5">
                Começar agora
              </LinkButton>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
