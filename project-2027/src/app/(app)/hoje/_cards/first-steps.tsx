import { ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { LinkButton } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-button";
import type { FirstStep } from "@/lib/support";
import { hideFirstSteps } from "../actions";

/**
 * Por onde começar: um passo em destaque e os dois seguintes. Cada passo se marca sozinho quando a
 * pessoa faz de verdade, e a lista inteira fica em Ajuda.
 */
export function FirstStepsCard({ steps }: { steps: FirstStep[] }) {
  const pending = steps.filter((s) => !s.done);
  const next = pending[0];
  if (!next) return null;
  const done = steps.length - pending.length;
  return (
    <section aria-labelledby="primeiros-passos-titulo" data-testid="primeiros-passos" className="card-enter rounded-card border border-accent-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps text-accent-bright">Primeiros passos</p>
          <h2 id="primeiros-passos-titulo" className="mt-1.5 text-lg font-semibold leading-snug text-fg">
            {done === 0 ? "Comece por aqui" : "Continue de onde parou"}
          </h2>
        </div>
        <ActionButton action={hideFirstSteps} variant="ghost" size="icon-sm" ariaLabel="Ocultar os primeiros passos" title="Ocultar" className="-mr-2 -mt-2 size-11">
          <X className="size-4" aria-hidden />
        </ActionButton>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Primeiros passos concluídos">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
        <span className="num text-sm font-semibold text-muted">
          {done} de {steps.length}
        </span>
      </div>

      <div className="mt-4 rounded-2xl border border-accent-line bg-accent-soft/50 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-fg">{next.title}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-muted">{next.description}</p>
        </div>
        <LinkButton href={next.href} className="mt-3 w-full shrink-0 sm:mt-0 sm:w-auto">
          {next.cta}
        </LinkButton>
      </div>

      {pending.length > 1 && (
        <ul className="mt-1 divide-y divide-line">
          {pending.slice(1, 3).map((s) => (
            <li key={s.key}>
              <Link href={s.href} className="flex min-h-12 items-center gap-3 py-2 text-[15px] font-medium text-fg hover:text-accent-bright">
                <span className="size-5 shrink-0 rounded-full border border-line-strong" aria-hidden />
                <span className="min-w-0 flex-1">{s.title}</span>
                <ChevronRight className="size-4 shrink-0 text-dim" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pending.length > 3 && (
        <Link href="/ajuda#primeiros-passos" className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-accent-bright hover:underline">
          Ver todos os passos
        </Link>
      )}
    </section>
  );
}
