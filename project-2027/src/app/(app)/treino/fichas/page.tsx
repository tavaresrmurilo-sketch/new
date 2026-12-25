import { AlertTriangle, ClipboardList, FileUp, Plus, Sparkles, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getPlansWithItems } from "@/lib/data/training";
import { weekdayLong, weekdayShort } from "@/lib/dates";
import { plural } from "@/lib/plural";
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

/** A letra de "Treino A · Peito e tríceps": no celular, cada dia da semana só tem a largura de uma palavra curta. */
const planLetter = (name: string) => name.match(/^\S+ ([A-Z])(?=\W|$)/)?.[1];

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
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-accent-bright">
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

const WEEK = [1, 2, 3, 4, 5, 6, 0];

/** Organização da semana: a ficha de cada dia, conflitos e fichas fora dos dias de treino. */
function WeekOverview({ plans, gymDays }: { plans: Array<{ id: string; name: string; color: string; weekdays: number[]; sortOrder: number }>; gymDays: number[] }) {
  const days = WEEK.map((d) => ({
    day: d,
    gym: gymDays.includes(d),
    plans: plans.filter((p) => p.weekdays.includes(d)).sort((a, b) => a.sortOrder - b.sortOrder),
  }));
  const conflicts = days.filter((d) => d.gym && d.plans.length > 1);
  const outside = days.filter((d) => !d.gym && d.plans.length > 0);
  return (
    <Card className="mb-5">
      <CardBody className="pt-5">
        <p className="label-caps mb-3">Sua semana</p>
        <ol className="grid grid-cols-7 gap-1.5">
          {days.map((d) => {
            const plan = d.gym ? d.plans[0] : undefined;
            return (
              <li
                key={d.day}
                className="flex min-h-[86px] flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface-2/50 px-1 py-2.5 text-center max-[374px]:min-h-14 max-[374px]:px-0"
              >
                <span className="sr-only">{`${weekdayLong(d.day)}: ${plan ? plan.name : d.gym ? "treino livre" : "descanso"}`}</span>
                <span aria-hidden className={cn("text-[11px] font-semibold uppercase max-[374px]:text-[10px]", d.gym ? "text-accent-bright" : "text-dim")}>{weekdayShort(d.day)}</span>
                {plan ? (
                  <>
                    <span className="h-1.5 w-6 rounded-full" style={{ background: planColor(plan.color) }} aria-hidden />
                    <span aria-hidden className="line-clamp-3 text-[11px] font-medium leading-tight text-fg max-sm:hidden">{plan.name}</span>
                    <span aria-hidden className={cn("text-fg sm:hidden", planLetter(plan.name) ? "text-[15px] font-semibold leading-tight" : "line-clamp-3 w-full text-[11px] leading-tight break-words hyphens-auto max-[374px]:hidden")}>
                      {planLetter(plan.name) ?? plan.name}
                    </span>
                  </>
                ) : (
                  <span aria-hidden className="mt-auto text-[10.5px] leading-tight text-dim max-[374px]:hidden">
                    {d.gym ? "Livre" : <><span className="sm:hidden">Folga</span><span className="max-sm:hidden">Descanso</span></>}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        {conflicts.length > 0 && (
          <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-warn">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {conflicts.map((d) => `${weekdayLong(d.day)}: ${d.plans.length} fichas — vale a primeira da lista (${d.plans[0].name})`).join(" · ")}. Ajuste os dias nas fichas.
          </p>
        )}
        {outside.length > 0 && (
          <p className="mt-2 text-xs leading-relaxed text-dim">
            {outside.map((d) => weekdayLong(d.day)).join(", ")} {outside.length === 1 ? "tem ficha, mas não é dia" : "têm ficha, mas não são dias"} de treino na sua rotina.{" "}
            <Link href="/ajustes#rotina" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
              Ajustar dias de treino
            </Link>
          </p>
        )}
      </CardBody>
    </Card>
  );
}

/** Treinos prontos ficam como opção: a ficha principal é a do instrutor, cadastrada ou importada. */
function OptionalTemplates({ recommended }: { recommended: TemplateSet }) {
  return (
    <details id="prontos" className="group scroll-mt-24 rounded-[var(--radius-card)] border border-line bg-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-fg">
        <span>
          Não tem uma ficha? <span className="text-muted">Use um treino pronto (opcional)</span>
        </span>
        <span className="text-dim transition-transform group-open:rotate-180" aria-hidden>
          ▾
        </span>
      </summary>
      <div className="border-t border-line px-4 pb-4 pt-3">
        <p className="mb-3 text-xs leading-relaxed text-dim">Os treinos prontos são um ponto de partida geral. Se você treina com instrutor ou personal, prefira cadastrar a ficha que recebeu.</p>
        <TemplatePicker recommended={recommended} compact />
      </div>
    </details>
  );
}

export default async function PlansPage({ searchParams }: PageProps<"/treino/fichas">) {
  const { user, profile, tz } = await getContext();
  const imported = Number((await searchParams).importadas) || 0;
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
        subtitle="Cadastre exatamente o treino que você recebeu da academia ou do personal: fichas A, B, C... com séries, repetições, cargas e descanso."
        actions={
          <>
            <LinkButton href="/treino/importar" variant="secondary" size="md" aria-label="Importar ficha">
              <FileUp className="size-4" /> Importar
            </LinkButton>
            <SheetButton title="Nova ficha" label="Nova" icon={<Plus className="size-4" />}>
              <PlanForm />
            </SheetButton>
          </>
        }
      />
      <TreinoNav />

      {imported > 0 && (
        <p role="status" className="mb-4 rounded-card border border-accent-line bg-accent-soft px-5 py-4 text-sm text-fg">
          {imported} {imported === 1 ? "ficha importada" : "fichas importadas"}. Confira os dias e horários de cada uma: os lembretes de academia seguem as suas fichas.
        </p>
      )}

      {plans.length === 0 ? (
        <div className="space-y-4">
          <Card>
            <EmptyState
              icon={<ClipboardList />}
              title="Cadastre a ficha da sua academia"
              description="Digite o treino que o seu instrutor passou (exercícios, séries, repetições, cargas e descanso) ou importe de outro app, foto, captura de tela ou PDF."
            />
            <CardBody className="flex flex-col gap-2 pt-0 sm:flex-row">
              <SheetButton title="Nova ficha" label="Cadastrar ficha" icon={<Plus className="size-4" />} size="lg" className="sm:flex-1">
                <PlanForm />
              </SheetButton>
              <LinkButton href="/treino/importar" variant="secondary" size="lg" className="sm:flex-1">
                <FileUp className="size-4" /> Importar ficha
              </LinkButton>
            </CardBody>
          </Card>
          <p className="px-1 text-xs text-dim">
            Treina por conta própria em {(PLACE_LABEL[profile.trainingPlace] ?? "academia").toLowerCase()}, nível {(LEVEL_LABEL[profile.experienceLevel] ?? "iniciante").toLowerCase()}? Os treinos prontos abaixo são opcionais.
          </p>
          <OptionalTemplates recommended={recommended} />
        </div>
      ) : (
        <>
          <WeekOverview plans={active} gymDays={profile.gymDays} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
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
                      <Badge>{plural(p.items.length, "exercício", "exercícios")}</Badge>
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

          <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-surface px-5 py-4 sm:flex sm:items-center sm:gap-4">
            <p className="flex items-start gap-3 text-sm leading-relaxed text-muted sm:flex-1">
              <UserRound className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
              Treina com personal ou professor? Gere um link para ele ajustar suas fichas (acesso só a fichas e histórico de treinos).
            </p>
            <LinkButton href="/ajustes#profissional" variant="secondary" size="sm" className="mt-3 max-sm:ml-8 sm:mt-0">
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

          <SectionTitle>Treinos prontos (opcional)</SectionTitle>
          <OptionalTemplates recommended={recommended} />
        </>
      )}
    </div>
  );
}
