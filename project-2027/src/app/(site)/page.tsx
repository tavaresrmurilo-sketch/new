import {
  BedDouble,
  Bell,
  CalendarCheck,
  Check,
  Download,
  Droplets,
  Gift,
  HeartPulse,
  Lock,
  MonitorSmartphone,
  PlusSquare,
  Server,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OriginTracker } from "@/components/features/origin-tracker";
import { LinkButton } from "@/components/ui/button";
import { getSession } from "@/lib/auth/session";
import { appUrl } from "@/lib/env";
import { normalizeReferralCode } from "@/lib/referral-rules";
import { findReferrer } from "@/lib/referrals";
import { FeatureTour } from "./_components/feature-tour";
import { InstallButton } from "./_components/install-button";
import { DESCRIPTION, FAQ, PRICING, SLOGAN, STEPS, structuredData, TOUR } from "./_components/landing-content";
import { PhoneScreen } from "./_components/phone-screen";
import { ShareButtons } from "./_components/share-buttons";

const TITLE = `PROJECT 2027 · ${SLOGAN}`;
const OG_IMAGE = { url: "/landing/og.png", width: 1200, height: 630, alt: `PROJECT 2027 — ${SLOGAN}` };

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { type: "website", locale: "pt_BR", url: "/", siteName: "PROJECT 2027", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE.url] },
};

const BENEFITS = [
  { icon: UserRound, title: "Do seu jeito", text: "Comece só com o e-mail. Depois, se quiser, conte seus objetivos, rotina, local de treino e preferências alimentares." },
  { icon: Sparkles, title: "Grátis e sem anúncios", text: "Crie a conta e use o app sem pagar nada e sem propaganda atrapalhando a sua rotina." },
  {
    icon: HeartPulse,
    title: "Recomendações por idade",
    text: "Para menores de 18 anos, nada de dietas restritivas, contagem de calorias ou metas de emagrecimento. Sono e treinos seguem a faixa etária.",
  },
  { icon: BedDouble, title: "Sono e recuperação", text: "Registre o sono e faça o check-in da manhã em segundos para ajustar o treino do dia ao seu corpo." },
  { icon: CalendarCheck, title: "Agenda e tarefas", text: "Tarefas e compromissos ao lado dos treinos e das refeições, com lembrete na hora marcada." },
  { icon: MonitorSmartphone, title: "Em qualquer aparelho", text: "iPhone, Android e computador, direto no navegador. Instale na tela inicial para abrir como um app." },
];

const SECURITY = [
  { icon: Lock, title: "Conta isolada", text: "Cada pessoa só acessa os próprios registros. Treinos, refeições e sono não aparecem para mais ninguém." },
  { icon: ShieldCheck, title: "Proteção no acesso", text: "Entrada por código de uso único no e-mail (sem senha para vazar), sessões seguras e bloqueio de cadastros automáticos e tentativas abusivas." },
  { icon: HeartPulse, title: "Dados de saúde com autorização", text: "Os dados de saúde só são usados para personalizar o app, com a sua autorização no cadastro." },
  { icon: Server, title: "Banco de dados no Brasil", text: "Os dados ficam em São Paulo. Sem anúncios e sem venda de dados para ninguém." },
  { icon: Download, title: "Leve seus dados", text: "Baixe uma cópia completa dos seus registros quando quiser, em Ajustes › Seus dados." },
  { icon: Trash2, title: "Exclusão de verdade", text: "Ao excluir a conta, todos os registros são apagados. Sem perguntas." },
];

/** Exemplos reais de lembretes do app (os textos são os mesmos das notificações). */
function HeroVisual() {
  return (
    <figure className="relative mx-auto w-full max-w-[380px]">
      <div className="pointer-events-none absolute -inset-y-6 inset-x-0 rounded-full bg-accent/15 blur-3xl sm:-inset-x-10" aria-hidden />
      <div className="float-y relative">
        <PhoneScreen
          src={TOUR[0]!.image.src}
          alt="Tela Hoje do PROJECT 2027 com o progresso do dia, água, treino e hábitos (dados de exemplo)"
          priority
          className="mx-auto w-[min(70vw,290px)]"
        />
      </div>
      <div aria-hidden className="toast-in absolute left-0 top-14 w-[min(230px,62vw)] rounded-2xl border border-line-strong bg-surface-2/95 p-3 shadow-2xl backdrop-blur sm:-left-8">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-fg">
          <Droplets className="size-4 text-cyan" />
          Hora de beber água
        </p>
        <p className="mt-1 text-xs leading-snug text-muted">Você registrou 1,5 de 2,5 L hoje.</p>
      </div>
      <div aria-hidden className="toast-in absolute right-0 bottom-28 w-[min(230px,62vw)] rounded-2xl border border-line-strong bg-surface-2/95 p-3 shadow-2xl backdrop-blur [animation-delay:0.6s] sm:-right-8">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-fg">
          <Bell className="size-4 text-accent-bright" />
          Hora de alongar
        </p>
        <p className="mt-1 text-xs leading-snug text-muted">5 a 10 minutos de alongamento soltam o corpo e ajudam a relaxar.</p>
      </div>
      <figcaption className="mt-6 text-center text-xs text-dim">Telas reais do app, com dados de exemplo.</figcaption>
    </figure>
  );
}

function SectionTitle({ id, eyebrow, title, text }: { id: string; eyebrow: string; title: string; text?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="label-caps text-accent-bright">{eyebrow}</p>
      <h2 id={id} className="num mt-3 text-4xl font-bold uppercase leading-[0.95] tracking-tight sm:text-5xl">
        {title}
      </h2>
      {text && <p className="mt-4 text-base leading-relaxed text-muted">{text}</p>}
    </div>
  );
}

export default async function LandingPage({ searchParams }: PageProps<"/">) {
  if (await getSession()) redirect("/hoje");
  const base = appUrl() ?? "https://project-2027-app.vercel.app";
  // Convite (?ref=CODIGO): aviso no topo e o código já vai junto para o cadastro.
  const ref = normalizeReferralCode((await searchParams).ref);
  const invited = ref && (await findReferrer(ref)) ? ref : null;
  const signupHref = invited ? `/cadastro?convite=${invited}` : "/cadastro";
  // "<" escapado: o JSON fica seguro dentro da tag <script>.
  const jsonLd = JSON.stringify(structuredData(base)).replace(/</g, "\\u003c");
  return (
    <main className="overflow-x-clip">
      <OriginTracker countVisit />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      {invited && (
        <div className="mx-auto max-w-6xl px-5 pt-2 sm:px-8">
          <p role="status" className="flex items-start gap-3 rounded-2xl border border-accent-line bg-accent-soft px-4 py-3 text-sm text-fg">
            <Gift className="mt-0.5 size-5 shrink-0 text-accent-bright" aria-hidden />
            <span>
              <strong className="font-semibold">Você recebeu um convite!</strong> Crie sua conta grátis: o convite já vai junto, é só preencher o cadastro.
            </span>
          </p>
        </div>
      )}

      <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-16 pt-6 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:pb-24 lg:pt-14">
        <div>
          <p className="label-caps text-accent-bright">Treino · Alimentação · Hidratação · Sono · Hábitos</p>
          <h1 className="num mt-4 text-[52px] font-extrabold uppercase leading-[0.88] tracking-tight sm:text-7xl lg:text-[86px]">
            Sua melhor versão <span className="text-brand">começa hoje.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{DESCRIPTION}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href={signupHref} size="lg" data-cta="topo">
              Criar conta grátis
            </LinkButton>
            <LinkButton href="#recursos" variant="secondary" size="lg">
              Ver como funciona
            </LinkButton>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
            {["Grátis e sem anúncios", "Cadastro em 1 minuto, sem senha", "iPhone, Android e computador"].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <Check className="size-4 text-accent-bright" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-5 text-xs text-dim">A partir de 13 anos. Menores de 18 precisam da ciência e da concordância do responsável legal.</p>
        </div>
        <HeroVisual />
      </section>

      <section className="reveal mx-auto max-w-6xl px-5 py-14 sm:px-8" aria-labelledby="como-funciona">
        <SectionTitle id="como-funciona" eyebrow="Como funciona" title="Comece em menos de um minuto" />
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="card-sheen relative rounded-[var(--radius-card)] border border-line bg-surface p-6">
              <span className="num text-5xl font-extrabold leading-none text-brand" aria-hidden>
                {i + 1}
              </span>
              <h3 className="mt-4 text-lg font-semibold text-fg">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="recursos" className="reveal mx-auto max-w-6xl scroll-mt-6 px-5 py-14 sm:px-8" aria-labelledby="recursos-titulo">
        <SectionTitle id="recursos-titulo" eyebrow="Por dentro do app" title="Tudo o que a sua rotina precisa" text="Toque nas abas para ver cada parte do app. As telas são capturas reais, com dados de exemplo." />
        <div className="mt-10">
          <FeatureTour items={TOUR} />
        </div>
      </section>

      <section className="reveal mx-auto max-w-6xl px-5 py-14 sm:px-8" aria-labelledby="beneficios">
        <SectionTitle id="beneficios" eyebrow="Benefícios" title="Feito para o seu dia a dia" />
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map((b) => (
            <li key={b.title} className="card-sheen rounded-[var(--radius-card)] border border-line bg-surface p-5">
              <span className="flex size-10 items-center justify-center rounded-2xl bg-accent-soft text-accent-bright">
                <b.icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-4 text-[17px] font-semibold text-fg">{b.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{b.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="planos" className="reveal mx-auto max-w-6xl scroll-mt-6 px-5 py-14 sm:px-8" aria-labelledby="planos-titulo">
        <SectionTitle id="planos-titulo" eyebrow="Planos" title="Comece grátis" text="Tudo o que existe hoje no app é gratuito. O Premium está previsto e ainda não é cobrado." />
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <div className="card-sheen relative flex flex-col rounded-[var(--radius-card)] border border-accent-line bg-surface p-6">
            <p className="label-caps text-accent-bright">{PRICING.free.name}</p>
            <p className="mt-3 flex items-baseline gap-2">
              <span className="num text-5xl font-extrabold text-fg">{PRICING.free.price}</span>
              <span className="text-sm text-muted">{PRICING.free.period}</span>
            </p>
            <ul className="mt-5 flex-1 space-y-2.5 text-sm text-muted">
              {PRICING.free.points.map((point) => (
                <li key={point} className="flex gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-accent-bright" aria-hidden />
                  {point}
                </li>
              ))}
            </ul>
            <LinkButton href={signupHref} className="mt-6 w-full" data-cta="planos">
              Criar conta grátis
            </LinkButton>
          </div>
          <div className="card-sheen relative flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="label-caps text-gold">{PRICING.premium.name}</p>
              <span className="rounded-full bg-gold/15 px-2.5 py-0.5 text-[11px] font-semibold text-gold">{PRICING.premium.status}</span>
            </div>
            <p className="mt-3 flex items-baseline gap-2">
              <span className="num text-5xl font-extrabold text-fg">{PRICING.premium.price}</span>
              <span className="text-sm text-muted">{PRICING.premium.period}</span>
            </p>
            <ul className="mt-5 flex-1 space-y-2.5 text-sm text-muted">
              {PRICING.premium.points.map((point) => (
                <li key={point} className="flex gap-2.5">
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
                  {point}
                </li>
              ))}
            </ul>
            <p className="mt-6 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-xs leading-relaxed text-dim">{PRICING.premium.note}</p>
          </div>
        </div>
      </section>

      <section id="seguranca" className="reveal mx-auto max-w-6xl scroll-mt-6 px-5 py-14 sm:px-8" aria-labelledby="seguranca-titulo">
        <div className="card-sheen relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface p-6 sm:p-10">
          <div className="pointer-events-none absolute -right-24 -top-32 size-96 rounded-full bg-accent/10 blur-3xl" aria-hidden />
          <SectionTitle id="seguranca-titulo" eyebrow="Segurança e privacidade" title="Seus dados, sob o seu controle" text="Saúde é assunto pessoal. Por isso, o app foi construído para guardar o mínimo e proteger tudo." />
          <ul className="mt-10 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {SECURITY.map((s) => (
              <li key={s.title} className="flex gap-4">
                <s.icon className="mt-0.5 size-5 shrink-0 text-accent-bright" aria-hidden />
                <div>
                  <h3 className="text-[15px] font-semibold text-fg">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{s.text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-sm text-muted">
            Detalhes na{" "}
            <Link href="/privacidade" className="font-semibold text-accent-bright underline underline-offset-2">
              Política de Privacidade
            </Link>{" "}
            e nos{" "}
            <Link href="/termos" className="font-semibold text-accent-bright underline underline-offset-2">
              Termos de Uso
            </Link>
            .
          </p>
        </div>
      </section>

      <section id="instalar" className="reveal mx-auto max-w-6xl scroll-mt-6 px-5 py-14 sm:px-8" aria-labelledby="instalar-titulo">
        <SectionTitle
          id="instalar-titulo"
          eyebrow="Instale no celular"
          title="Um app na sua tela inicial, sem loja"
          text="Instalado, o PROJECT 2027 abre em tela cheia e envia lembretes mesmo fechado. Não ocupa espaço como um app de loja."
        />
        <div className="mt-8">
          <InstallButton />
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="card-sheen rounded-[var(--radius-card)] border border-line bg-surface p-6">
            <h3 className="flex items-center gap-2 text-lg font-semibold text-fg">
              <Smartphone className="size-5 text-accent-bright" aria-hidden />
              iPhone (Safari)
            </h3>
            <ol className="mt-4 space-y-3 text-sm leading-relaxed text-muted">
              <li className="flex gap-3">
                <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">1</span>
                <span>Abra o PROJECT 2027 no Safari.</span>
              </li>
              <li className="flex gap-3">
                <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">2</span>
                <span>
                  Toque em Compartilhar <Share className="inline size-4 align-text-bottom text-fg" aria-label="(ícone de quadrado com seta para cima)" />.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">3</span>
                <span>
                  Escolha <strong className="font-semibold text-fg">Adicionar à Tela de Início</strong> <PlusSquare className="inline size-4 align-text-bottom text-fg" aria-hidden /> (se não aparecer,
                  role a lista de opções) e toque em Adicionar.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">4</span>
                <span>Abra pelo ícone novo e ative os lembretes em Ajustes › Lembretes (iOS 16.4 ou mais recente).</span>
              </li>
            </ol>
          </div>
          <div className="card-sheen rounded-[var(--radius-card)] border border-line bg-surface p-6">
            <h3 className="flex items-center gap-2 text-lg font-semibold text-fg">
              <Smartphone className="size-5 text-accent-bright" aria-hidden />
              Android (Chrome)
            </h3>
            <ol className="mt-4 space-y-3 text-sm leading-relaxed text-muted">
              <li className="flex gap-3">
                <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">1</span>
                <span>Abra o PROJECT 2027 no Chrome.</span>
              </li>
              <li className="flex gap-3">
                <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">2</span>
                <span>
                  Toque em <strong className="font-semibold text-fg">Instalar agora</strong>, acima, ou no menu ⋮ e em <strong className="font-semibold text-fg">Instalar app</strong>{" "}
                  (ou Adicionar à tela inicial).
                </span>
              </li>
              <li className="flex gap-3">
                <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">3</span>
                <span>Confirme em Instalar.</span>
              </li>
              <li className="flex gap-3">
                <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">4</span>
                <span>Abra pelo ícone novo e ative os lembretes em Ajustes › Lembretes.</span>
              </li>
            </ol>
          </div>
        </div>
        <p className="mt-4 text-sm text-muted">No computador, o Chrome e o Edge mostram o botão de instalar na barra de endereço.</p>
      </section>

      <section id="perguntas" className="reveal mx-auto max-w-3xl scroll-mt-6 px-5 py-14 sm:px-8" aria-labelledby="perguntas-titulo">
        <SectionTitle id="perguntas-titulo" eyebrow="Perguntas frequentes" title="Ficou alguma dúvida?" />
        <div className="mt-8 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface">
          {FAQ.map((item) => (
            <details key={item.q} className="group px-5">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15px] font-semibold text-fg marker:content-none">
                {item.q}
                <span className="text-xl leading-none text-accent-bright transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="pb-5 text-sm leading-relaxed text-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="reveal mx-auto max-w-6xl px-5 py-14 sm:px-8" aria-labelledby="comece">
        <div className="card-sheen relative overflow-hidden rounded-[var(--radius-card)] border border-accent-line bg-surface px-6 py-12 text-center sm:px-10 sm:py-16">
          <div className="pointer-events-none absolute -left-24 -top-28 size-96 rounded-full bg-accent/15 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-32 -right-24 size-96 rounded-full bg-emerald/10 blur-3xl" aria-hidden />
          <h2 id="comece" className="num relative text-5xl font-extrabold uppercase leading-[0.9] tracking-tight sm:text-7xl">
            Sua melhor versão <span className="text-brand">começa hoje.</span>
          </h2>
          <p className="relative mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted">Crie a sua conta grátis e receba um plano de treinos, refeições e hábitos feito para a sua rotina.</p>
          <div className="relative mt-8 flex justify-center">
            <LinkButton href={signupHref} size="lg" data-cta="final">
              Criar conta grátis
            </LinkButton>
          </div>
          <div className="relative mt-10 border-t border-line pt-8">
            <p className="text-sm font-semibold text-fg">Conhece alguém que também quer começar? Compartilhe:</p>
            <ShareButtons baseUrl={base} className="mt-4 justify-center" />
          </div>
        </div>
      </section>
    </main>
  );
}
