import { Bell, ChevronRight, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { LogoMark } from "@/components/shell/logo";
import { LinkButton } from "@/components/ui/button";
import { SheetButton } from "@/components/ui/sheet";
import type { AppContext } from "@/lib/context";
import type { DashboardCardId } from "@/lib/dashboard";
import type { DayAgenda } from "@/lib/data/agenda";
import { getPoints } from "@/lib/data/points";
import { prepDayInfo } from "@/lib/data/summary";
import { capitalize, formatDateFull, formatDateLong, greeting } from "@/lib/dates";
import { DAY_MAX } from "@/lib/points/engine";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { DashboardCustomizer } from "../_components/dashboard-customizer";

/** Alto da tela Hoje: perfil ao lado da saudação, avisos, personalização e o botão dos pontos. */
export function HomeHeader({ ctx, day, unread, layout }: { ctx: AppContext; day: DayAgenda; unread: number; layout: { order: DashboardCardId[]; hidden: ReadonlySet<DashboardCardId> } }) {
  const { user, profile, now, today } = ctx;
  const firstName = user.name.split(" ")[0];
  const journey = prepDayInfo(profile, today);
  return (
    <header>
      <div className="flex items-center gap-3">
        <Link
          href="/ajustes#perfil"
          aria-label="Seu perfil"
          title="Seu perfil"
          className="flex size-14 shrink-0 items-center justify-center rounded-full max-[359px]:size-12 border-2 border-accent bg-accent-soft ring-2 ring-leaf ring-offset-2 ring-offset-bg transition-transform active:scale-95 motion-reduce:active:scale-100"
          data-testid="perfil"
        >
          <span className="num text-[24px] font-bold leading-none text-accent-bright" aria-hidden>
            {firstName!.slice(0, 1).toUpperCase()}
          </span>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="title text-[25px] leading-[1.1] sm:text-[34px]">
            {greeting(now.hour)}, {firstName}
          </h1>
          <p className="mt-1 text-[13px] leading-snug text-muted">{capitalize(formatDateLong(today))}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 self-start max-[359px]:gap-1 lg:mr-[176px]">
          <LinkButton
            href="/notificacoes"
            variant="secondary"
            size="icon"
            className="relative border-line"
            aria-label={unread > 0 ? `Notificações: ${unread === 1 ? "1 não lida" : `${unread} não lidas`}` : "Notificações"}
            title="Notificações"
          >
            <Bell className="size-[18px]" aria-hidden />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-white ring-2 ring-bg" aria-hidden>
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </LinkButton>
          <SheetButton
            title="Personalizar o painel"
            description="Escolha o que aparece na tela Hoje."
            ariaLabel="Personalizar o painel"
            icon={<SlidersHorizontal className="size-[18px]" aria-hidden />}
            variant="secondary"
            size="icon"
            className="border-line"
          >
            <DashboardCustomizer order={layout.order} hidden={[...layout.hidden]} />
          </SheetButton>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">
        {journey.dayNumber !== null ? `Dia ${journey.dayNumber} da sua jornada` : `Sua jornada começa em ${formatDateFull(profile.prepStartDate)}`}
        {day.restDay ? " · Dia de descanso" : day.gymDay ? " · Dia de treino" : ""}
      </p>
      <Suspense fallback={<PointsShell />}>
        <PointsButton ctx={ctx} />
      </Suspense>
    </header>
  );
}

const shell = "card-sheen mt-3 flex min-h-[68px] items-center gap-3 rounded-card border border-gold-line bg-gold-soft px-3.5 py-2.5 max-[359px]:gap-2.5 max-[359px]:px-3";
const Mark = () => <LogoMark id="logo-pontos" tone="ouro" halo="var(--mark-gold-halo)" className="size-12 max-[359px]:size-10" />;

/** Mesmo tamanho do botão: os pontos chegam sem empurrar o resto da tela. */
function PointsShell() {
  return (
    <div className={shell} aria-hidden>
      <Mark />
      <span className="skeleton h-5 w-40" />
    </div>
  );
}

/** Botão da pontuação, com o símbolo dourado: leva aos pontos e ao ranking. */
async function PointsButton({ ctx }: { ctx: AppContext }) {
  const points = await getPoints(ctx.user.id, ctx.profile, ctx.today);
  return (
    <Link href="/evolucao/ranking" className={`${shell} transition-[border-color,transform] hover:border-gold active:scale-[0.99] motion-reduce:active:scale-100`} data-testid="botao-pontos">
      <Mark />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-tight text-fg">
          <span className="num text-[24px] font-bold leading-none">{points.today.points}</span>
          <span className="max-[359px]:hidden"> de {DAY_MAX}</span> pontos hoje
        </span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted">
          {points.total.toLocaleString("pt-BR")} no total<span className="max-[359px]:hidden"> · Nível {points.level.level}</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5 text-sm font-bold text-gold">
        {isMinorOrUnknown(ctx.age) ? "Ver" : "Ranking"}
        <ChevronRight className="size-4" aria-hidden />
      </span>
    </Link>
  );
}
