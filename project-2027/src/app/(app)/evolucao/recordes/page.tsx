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
import { bestCompetitionTotals, getCompetitions, getDiveScores, getPersonalRecords } from "@/lib/data/sports";
import { getStrengthBests } from "@/lib/data/training";
import { formatDateBr, formatDateShort } from "@/lib/dates";
import { labelOf, PR_CATEGORIES } from "@/lib/labels";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import { formatScore } from "@/lib/sports/dive";
import { deleteRecord } from "../actions";
import { EvoNav } from "../_components/evo-nav";
import { RecordForm } from "../_components/forms";

export const metadata: Metadata = { title: "Recordes" };

const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export default async function RecordsPage() {
  const { user, today } = await getContext();
  const [records, competitions, dives, strength] = await Promise.all([getPersonalRecords(user.id), getCompetitions(user.id), getDiveScores(user.id), getStrengthBests(user.id)]);

  const groups = new Map<string, typeof records>();
  for (const r of records) groups.set(r.name, [...(groups.get(r.name) ?? []), r]);
  const manual = [...groups.entries()].map(([name, list]) => {
    const better = list[0].betterDirection === "menor" ? (a: number, b: number) => a < b : (a: number, b: number) => a > b;
    const best = list.reduce((acc, r) => (better(r.value, acc.value) ? r : acc), list[0]);
    const chronological = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const first = chronological[0];
    return { name, list: [...list].sort((a, b) => b.date.localeCompare(a.date)), best, first };
  });

  const compBests = [...bestCompetitionTotals(competitions).entries()];
  const diveBests = new Map<string, { code: string; event: string; total: number; date: string }>();
  for (const d of dives) {
    const key = `${d.event}:${d.diveCode}`;
    const current = diveBests.get(key);
    if (!current || d.totalScore > current.total) diveBests.set(key, { code: d.diveCode, event: d.event, total: d.totalScore, date: d.date });
  }
  const topDives = [...diveBests.values()].sort((a, b) => b.total - a.total).slice(0, 5);
  const topStrength = [...strength].sort((a, b) => b.e1rm - a.e1rm).slice(0, 5);

  return (
    <div>
      <PageHeader
        eyebrow="Evolução"
        title="Recordes"
        subtitle="Suas melhores marcas: as que você registra (testes físicos, listas de saltos) e as calculadas dos seus registros."
        actions={
          <SheetButton title="Nova marca" label="Nova" icon={<Plus className="size-4" />}>
            <RecordForm today={today} />
          </SheetButton>
        }
      />
      <EvoNav />

      <SectionTitle className="mt-0">Calculados dos seus registros</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader label="Competições" title="Melhor nota por prova" />
          <CardBody className="pt-2">
            {compBests.length === 0 ? (
              <p className="py-3 text-sm text-muted">Aparece quando você registrar resultados com nota total.</p>
            ) : (
              <ul className="divide-y divide-line">
                {compBests.map(([event, b]) => (
                  <li key={event} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm text-fg">{DIVE_EVENT_LABEL[event] ?? event}</span>
                      <span className="num text-xl font-bold text-fg">{formatScore(b.total)}</span>
                    </div>
                    <p className="truncate text-[11px] text-dim">
                      {b.competition} · {formatDateBr(b.date)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Saltos" title="Maiores notas" href="/evolucao/saltos" hrefLabel="Saltos" />
          <CardBody className="pt-2">
            {topDives.length === 0 ? (
              <p className="py-3 text-sm text-muted">Aparece quando você registrar notas de saltos.</p>
            ) : (
              <ul className="divide-y divide-line">
                {topDives.map((d) => (
                  <li key={`${d.event}-${d.code}`} className="flex items-baseline justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="num text-lg font-bold text-fg">{d.code}</span>
                      <span className="ml-2 text-[11px] text-dim">
                        {DIVE_EVENT_LABEL[d.event] ?? d.event} · {formatDateShort(d.date)}
                      </span>
                    </span>
                    <span className="num text-xl font-bold text-fg">{formatScore(d.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Academia" title="1RM estimado" href="/treino/evolucao" hrefLabel="Força" />
          <CardBody className="pt-2">
            {topStrength.length === 0 ? (
              <p className="py-3 text-sm text-muted">Aparece quando você concluir treinos com carga registrada.</p>
            ) : (
              <ul className="divide-y divide-line">
                {topStrength.map((s) => (
                  <li key={s.exerciseId} className="flex items-baseline justify-between gap-3 py-2.5">
                    <span className="min-w-0 truncate text-sm text-fg">{s.name}</span>
                    <span className="num shrink-0 text-lg font-bold text-fg">{fmt(s.e1rm)} kg</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[11px] leading-relaxed text-dim">Referência calculada das séries, não um teste de carga máxima.</p>
          </CardBody>
        </Card>
      </div>

      <SectionTitle>Marcas registradas</SectionTitle>
      {manual.length === 0 ? (
        <Card>
          <EmptyState
            icon={<TrendingUp />}
            title="Nenhuma marca registrada"
            description="Registre testes físicos (impulsão vertical, prancha, flexibilidade) e outras marcas pessoais para acompanhar a evolução."
          />
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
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
        Para registrar uma nova marca de um teste já existente, use o mesmo nome. <Link href="/evolucao/metas" className="text-accent-bright hover:underline">Transforme marcas em metas</Link>.
      </p>
    </div>
  );
}
