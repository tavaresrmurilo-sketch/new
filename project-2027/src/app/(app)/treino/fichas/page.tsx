import { ClipboardList, Plus, UserRound } from "lucide-react";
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
import { importSuggestedPlans } from "../actions";
import { PlanForm } from "../_components/plan-form";
import { planColor } from "../_components/plan-color";
import { TreinoNav } from "../_components/treino-nav";

export const metadata: Metadata = { title: "Fichas de treino" };

function sortWeekdays(days: number[]) {
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

export default async function PlansPage() {
  const { user, tz } = await getContext();
  const plans = await getPlansWithItems(user.id);
  const active = plans.filter((p) => p.isActive);
  const archived = plans.filter((p) => !p.isActive);
  const fmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: tz });

  return (
    <div>
      <PageHeader
        eyebrow="Preparação física"
        title="Fichas"
        subtitle="Monte e ajuste as fichas da academia. Seu instrutor também pode editar por um link seguro."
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
            description="Comece com as fichas sugeridas para saltos ornamentais (A: potência de pernas e core, B: tronco e ombros, C: corpo inteiro e estabilidade) ou crie a sua."
            action={
              <ActionButton action={importSuggestedPlans} variant="primary" size="md">
                Usar fichas sugeridas
              </ActionButton>
            }
          />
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
                      {p.updatedBy === "instrutor" ? ` pelo instrutor${p.updatedByName ? ` ${p.updatedByName}` : ""}` : ""}
                    </p>
                  </CardBody>
                </Card>
              </Link>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface px-5 py-4">
            <UserRound className="size-5 text-accent" />
            <p className="min-w-0 flex-1 text-sm text-muted">Quer que o instrutor ajuste as fichas? Gere um link de acesso (somente fichas e histórico de treinos).</p>
            <LinkButton href="/ajustes#instrutor" variant="secondary" size="sm">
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

          <div className="mt-6">
            <ConfirmButton action={importSuggestedPlans} variant="ghost" size="sm" confirmLabel="Criar mais 3 fichas?">
              Adicionar as fichas sugeridas
            </ConfirmButton>
          </div>
        </>
      )}
    </div>
  );
}
