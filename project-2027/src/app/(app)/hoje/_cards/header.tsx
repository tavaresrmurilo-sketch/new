import { Suspense } from "react";
import { LogoMark } from "@/components/shell/logo";
import Link from "@/components/ui/link";
import { ArrowIcon } from "@/components/ui/symbols";
import { cn } from "@/lib/cn";
import type { AppContext } from "@/lib/context";
import { getPoints } from "@/lib/data/points";
import { formatDateLong, greeting } from "@/lib/dates";
import { DAY_MAX } from "@/lib/points/engine";
import { isMinorOrUnknown } from "@/lib/profile-options";

/**
 * Alto da tela Hoje, nas medidas da referência: os pontos sob o eletrocardiograma, a saudação e o perfil à
 * direita. No computador, os pontos e o perfil ficam lado a lado, sob o traçado.
 */
export function HomeHeader({ ctx }: { ctx: AppContext }) {
  const { user, now, today } = ctx;
  const firstName = user.name.trim().split(/\s+/)[0] ?? "";
  const hello = `${greeting(now.hour)}, ${firstName}!`;
  return (
    <header className="-mt-[calc(23*var(--u))] grid grid-cols-[minmax(0,1fr)_auto] lg:mt-0 lg:min-h-[108px] lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-end lg:[--u:0.52px]">
      <div className="u-mr-2 col-span-2 flex justify-self-end lg:order-2 lg:col-span-1 lg:mb-3 lg:mr-5">
        <Suspense fallback={<PointsShell />}>
          <PointsButton ctx={ctx} />
        </Suspense>
      </div>
      <div className="u-mt-18 u-pl-7 min-w-0 lg:order-1 lg:mt-0 lg:self-center">
        {/* Nomes longos: a saudação diminui um pouco antes de quebrar em duas linhas. */}
        <h1 className={cn("title break-words", hello.length > 22 ? "u-text-60 u-leading-66" : "u-text-72 u-leading-72")}>{hello}</h1>
        <p className="num u-mt-4 u-text-47 u-leading-47 text-fg">
          Sua rotina de hoje<span className="sr-only">, {formatDateLong(today)}</span>
        </p>
      </div>
      <Link
        href="/ajustes#perfil"
        aria-label="Seu perfil"
        title="Seu perfil"
        className="u-size-105 u-mt-15 u-mr-6 u-ml-20 flex shrink-0 items-center justify-center rounded-full border-1 border-leaf bg-tile-green transition-transform active:scale-95 motion-reduce:active:scale-100 lg:order-3 lg:m-0"
        data-testid="perfil"
      >
        <span className="num u-text-57 font-bold leading-none text-fg" aria-hidden>
          {firstName.slice(0, 1).toUpperCase()}
        </span>
      </Link>
    </header>
  );
}

const pill = "u-h-53 u-rounded-12 u-pl-17 u-pr-13 relative inline-flex items-center border border-accent-line bg-accent-soft";

/** Mesmo lugar do botão enquanto os pontos chegam. */
function PointsShell() {
  return (
    <span className={cn(pill, "u-w-278")} aria-hidden>
      <LogoMark tone="ouro" small className="u-size-47" />
    </span>
  );
}

/** Botão da pontuação, com o símbolo dourado: leva aos pontos e ao ranking. */
async function PointsButton({ ctx }: { ctx: AppContext }) {
  const points = await getPoints(ctx.user.id, ctx.profile, ctx.today);
  return (
    <Link href="/evolucao/ranking" className={cn(pill, "tap-area transition-transform active:scale-[0.98] motion-reduce:active:scale-100")} data-testid="botao-pontos">
      <LogoMark tone="ouro" small className="u-size-47" />
      <span className="num u-ml-14 u-text-38 whitespace-nowrap font-bold leading-none text-fg">{points.total.toLocaleString("pt-BR")} pts</span>
      <ArrowIcon className="u-ml-10 u-size-33 text-accent" />
      <span className="sr-only">
        , {points.today.points} de {DAY_MAX} pontos hoje, nível {points.level.level}. {isMinorOrUnknown(ctx.age) ? "Ver os pontos" : "Ver os pontos e o ranking"}
      </span>
    </Link>
  );
}
