import { Plus, Trash2, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getPersonalRecords } from "@/lib/data/sports";
import { getStrengthBests } from "@/lib/data/training";
import { formatDateBr, formatDateShort } from "@/lib/dates";
import { labelOf, PR_CATEGORIES } from "@/lib/labels";
import { deleteRecord } from "../actions";
import { EvoNav } from "../_components/evo-nav";
import { RecordForm } from "../_components/forms";

export const metadata: Metadata = { title: "Recordes" };

const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export default async function RecordsPage() {
  const { user, today } = await getContext();
  const [records, strength] = await Promise.all([getPersonalRecords(user.id), getStrengthBests(user.id)]);

  const groups = new Map<string, typeof records>();
  for (const r of records) groups.set(r.name, [...(groups.get(r.name) ?? []), r]);
  const manual = [...groups.entries()].map(([name, list]) => {
    const better = list[0].betterDirection === "menor" ? (a: number, b: number) => a < b : (a: number, b: number) => a > b;
    const best = list.reduce((acc, r) => (better(r.value, acc.value) ? r : acc), list[0]);
    const chronological = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const first = chronological[0];
    return { name, list: [...list].sort((a, b) => b.date.localeCompare(a.date)), best, first };
  });

  const topStrength = [...strength].sort((a, b) => b.e1rm - a.e1rm).slice(0, 8);

  return (
    <div>
      <PageHeader
        eyebrow="Evolução"
        title="Recordes"
        subtitle="Suas melhores marcas: as que você registra (corrida, prancha, flexibilidade, cargas) e as calculadas dos seus treinos."
        actions={
          <SheetButton title="Nova marca" label="Nova" icon={<Plus className="size-4" />}>
            <RecordForm today={today} />
          </SheetButton>
        }
      />
      <EvoNav />

      <SectionTitle className="mt-0">Força · calculado dos seus treinos</SectionTitle>
      <Card>
        <CardHeader label="1RM estimado" title="Melhores cargas" href="/treino/evolucao" hrefLabel="Evolução da força" />
        <CardBody className="pt-2">
          {topStrength.length === 0 ? (
            <p className="py-3 text-sm text-muted">Aparece quando você concluir treinos com carga registrada.</p>
          ) : (
            <ul className="grid gap-x-6 divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
              {topStrength.map((s) => (
                <li key={s.exerciseId} className="flex items-center justify-between gap-3 py-2.5 sm:border-b sm:border-line">
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-fg">{s.name}</span>
                    <span className="block text-[11px] text-dim">
                      {s.reps}×{fmt(s.bestLoad)} kg · {formatDateShort(s.date)}
                    </span>
                  </span>
                  <span className="num shrink-0 text-lg font-bold text-fg">{fmt(s.e1rm)} kg</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-dim">Referência calculada das suas séries, não um teste de carga máxima.</p>
        </CardBody>
      </Card>

      <SectionTitle>Marcas registradas</SectionTitle>
      {manual.length === 0 ? (
        <Card>
          <EmptyState
            icon={<TrendingUp />}
            title="Nenhuma marca registrada"
            description="Registre marcas pessoais — tempo de corrida, prancha, flexões, flexibilidade — e acompanhe a sua evolução."
          />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {manual.map((g) => {
            const improved = g.list.length > 1 && g.best.id !== g.first.id;
            return (
              <li key={g.name}>
                <Card className="h-full p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-fg">{g.name}</p>
                      <Badge className="mt-1">{labelOf(PR_CATEGORIES, g.best.category)}</Badge>
                    </div>
                    <div className="text-right">
                      <p className="num text-3xl font-bold leading-none text-fg">
                        {fmt(g.best.value)} <span className="text-base text-muted">{g.best.unit}</span>
                      </p>
                      <p className="mt-1 text-[11px] text-dim">Melhor · {formatDateBr(g.best.date)}</p>
                    </div>
                  </div>
                  {improved && (
                    <p className="mt-3 text-xs text-ok">
                      {g.best.betterDirection === "menor" ? "−" : "+"}
                      {fmt(Math.abs(g.best.value - g.first.value))} {g.best.unit} desde {formatDateShort(g.first.date)}
                    </p>
                  )}
                  <ul className="mt-3 divide-y divide-line border-t border-line">
                    {g.list.map((r) => (
                      <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
                        <span className="w-20 text-xs tabular-nums text-dim">{formatDateBr(r.date)}</span>
                        <span className="num flex-1 text-[15px] text-fg">
                          {fmt(r.value)} {r.unit}
                          {r.notes && <span className="ml-2 font-sans text-xs text-dim">{r.notes}</span>}
                        </span>
                        <ConfirmButton action={deleteRecord.bind(null, r.id)} size="icon-sm" confirmLabel="Remover?" ariaLabel={`Remover marca de ${formatDateBr(r.date)}`}>
                          <Trash2 className="size-3.5" />
                        </ConfirmButton>
                      </li>
                    ))}
                  </ul>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-dim">
        Para registrar uma nova marca de um teste já existente, use o mesmo nome. <Link href="/evolucao/metas" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">Transforme marcas em metas</Link>.
      </p>
    </div>
  );
}
