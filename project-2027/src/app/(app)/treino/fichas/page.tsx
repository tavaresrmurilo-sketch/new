import { ClipboardList, Plus, Sparkles, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getPlansWithItems } from "@/lib/data/training";
import { weekdayShort } from "@/lib/dates";
import { LEVEL_LABEL, PLACE_LABEL } from "@/lib/profile-options";
import { TEMPLATE_BY_KEY, TEMPLATE_SETS, templateSetFor, type TemplateSet } from "@/lib/training/templates";
import { importSuggestedPlans } from "../actions";
import { PlanForm } from "../_components/plan-form";
import { planColor } from "../_components/plan-color";
import { TreinoNav } from "../_components/treino-nav";

export const metadata: Metadata = { title: "Fichas de treino" };

function sortWeekdays(days: number[]) {
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

function setPlans(set: TemplateSet) {
  return [...set.rotation, ...set.extras.filter((k) => !set.rotation.includes(k))]
    .map((k) => TEMPLATE_BY_KEY.get(k)?.name)
    .filter((n): n is string => Boolean(n));
}

/** Planos prontos: o recomendado para o perfil em destaque e os demais num painel recolhível. */
function TemplatePicker({ recommended, compact = false }: { recommended: TemplateSet; compact?: boolean }) {
  const others = TEMPLATE_SETS.filter((s) => s.key !== recommended.key);
  return (
    <div className={compact ? "" : "mt-2"}>
      <div className="rounded-[var(--radius-card)] border border-accent/30 bg-accent-soft p-4">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
          <Sparkles className="size-3.5" aria-hidden /> Recomendado para você
        </p>
        <p className="mt-2 font-semibold text-fg">{recommended.name}</p>
        <p className="mt-1 text-sm text-muted">{recommended.description}</p>
        <p className="mt-2 text-xs text-dim">{setPlans(recommended).join(" · ")}</p>
        <div className="mt-3">
          <ActionButton action={importSuggestedPlans.bind(null, recommended.key)} variant="primary" size="md">
            Usar este plano
          </ActionButton>
        </div>
      </div>
      <details className="group mt-3 rounded-[var(--radius-card)] border border-line bg-surface">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-fg">
          Ver outros planos prontos
          <span className="text-dim transition-transform group-open:rotate-180" aria-hidden>▾</span>
        </summary>
        <ul className="divide-y divide-line border-t border-line">
          {others.map((s) => (
            <li key={s.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-fg">{s.name}</p>
                <p className="mt-0.5 text-xs text-muted">{s.description}</p>
              </div>
              <ConfirmButton action={importSuggestedPlans.bind(null, s.key)} variant="secondary" size="sm" confirmLabel="Criar fichas?">
                Usar
              </ConfirmButton>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export default async function PlansPage() {
  const { user, profile, tz } = await getContext();
  const recommended = templateSetFor(profile.trainingPlace, profile.experienceLevel);
  const plans = await getPlansWithItems(user.id);
  const active = plans.filter((p) => p.isActive);
  const archived = plans.filter((p) => !p.isActive);
  const fmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: tz });

  return (
    <div>
      <PageHeader
        eyebrow="Treino"
        title="Fichas"
        subtitle="Monte e ajuste suas fichas de treino — academia, casa, aeróbico ou alongamento. Um profissional também pode editar por um link seguro."
        actions={
          <SheetButton title="Nova ficha" label="Nova" icon={<Plus className="size-4" />}>
            <PlanForm />
          </SheetButton>
        }
      />
      <TreinoNav />

      {plans.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList />}
            title="Nenhuma ficha ainda"
            description={`Comece com um plano pronto para o seu local de treino (${(PLACE_LABEL[profile.trainingPlace] ?? "academia").toLowerCase()}) e o seu nível (${(LEVEL_LABEL[profile.experienceLevel] ?? "iniciante").toLowerCase()}), ou crie sua ficha do zero.`}
          />
          <CardBody className="pt-0">
            <TemplatePicker recommended={recommended} compact />
          </CardBody>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {active.map((p) => (
              <Link key={p.id} href={`/treino/fichas/${p.id}`} className="group">
                <Card className="h-full transition-colors group-hover:border-line-strong">
                  <CardBody className="pt-5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="mt-1 h-8 w-1.5 rounded-full" style={{ background: planColor(p.color) }} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="text-lg font-semibold leading-snug text-fg">{p.name}</p>
                        {p.focus && <p className="mt-1 line-clamp-2 text-sm text-muted">{p.focus}</p>}
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {p.weekdays.length === 0 ? (
                        <Badge>Sem dia fixo</Badge>
                      ) : (
                        sortWeekdays(p.weekdays).map((d) => (
                          <Badge key={d} tone="accent">
                            {weekdayShort(d)}
                          </Badge>
                        ))
                      )}
                      <Badge>{p.items.length} exercícios</Badge>
                    </div>
                    <p className="mt-4 flex items-center gap-1.5 text-[11px] text-dim">
                      {p.updatedBy === "instrutor" && <UserRound className="size-3" />}
                      Atualizada em {fmt.format(p.updatedAt)}
                      {p.updatedBy === "instrutor" ? ` pelo profissional${p.updatedByName ? ` ${p.updatedByName}` : ""}` : ""}
                    </p>
                  </CardBody>
                </Card>
              </Link>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface px-5 py-4">
            <UserRound className="size-5 text-accent" />
            <p className="min-w-0 flex-1 text-sm text-muted">Treina com personal ou professor? Gere um link para ele ajustar suas fichas (acesso só a fichas e histórico de treinos).</p>
            <LinkButton href="/ajustes#profissional" variant="secondary" size="sm">
              Compartilhar
            </LinkButton>
          </div>

          {archived.length > 0 && (
            <>
              <SectionTitle>Arquivadas</SectionTitle>
              <Card>
                <CardBody className="py-1">
                  <ul className="divide-y divide-line">
                    {archived.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 py-3">
                        <Link href={`/treino/fichas/${p.id}`} className="min-w-0 flex-1 truncate text-[15px] text-muted hover:text-fg">
                          {p.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            </>
          )}

          <SectionTitle>Planos prontos</SectionTitle>
          <TemplatePicker recommended={recommended} />
        </>
      )}
    </div>
  );
}
