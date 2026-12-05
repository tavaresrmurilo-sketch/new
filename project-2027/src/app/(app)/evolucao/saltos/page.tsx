import { Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { LineSeries } from "@/components/charts/line-series";
import { StatTile } from "@/components/charts/stat-tile";
import { ParamSelect } from "@/components/features/param-select";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getCompetitions, getDiveScores } from "@/lib/data/sports";
import { addDays, formatDateShort } from "@/lib/dates";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import { formatScore, parseDiveCode } from "@/lib/sports/dive";
import { deleteDive } from "../actions";
import { EvoNav } from "../_components/evo-nav";
import { DiveForm } from "../_components/forms";

export const metadata: Metadata = { title: "Saltos" };

const CONTEXT_LABEL: Record<string, string> = { treino: "Treino", simulado: "Simulado", competicao: "Competição" };

export default async function DivesPage({ searchParams }: PageProps<"/evolucao/saltos">) {
  const sp = await searchParams;
  const { user, profile, today } = await getContext();
  const [dives, competitions] = await Promise.all([getDiveScores(user.id), getCompetitions(user.id)]);

  const lastDifficulty: Record<string, number> = {};
  for (const d of dives) {
    const key = `${d.event}:${d.diveCode}`;
    if (!(key in lastDifficulty)) lastDifficulty[key] = d.difficulty;
  }

  // Estatísticas por salto (prova + código).
  const byDive = new Map<string, { key: string; code: string; event: string; best: number; count: number; sum: number; lastDate: string }>();
  for (const d of dives) {
    const key = `${d.event}:${d.diveCode}`;
    const s = byDive.get(key) ?? { key, code: d.diveCode, event: d.event, best: 0, count: 0, sum: 0, lastDate: d.date };
    s.best = Math.max(s.best, d.totalScore);
    s.count += 1;
    s.sum += d.totalScore;
    if (d.date > s.lastDate) s.lastDate = d.date;
    byDive.set(key, s);
  }
  const diveStats = [...byDive.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  const selectedKey = typeof sp.salto === "string" && byDive.has(sp.salto) ? sp.salto : diveStats[0]?.key;
  const selected = selectedKey ? byDive.get(selectedKey) : undefined;
  const series = selected
    ? dives
        .filter((d) => `${d.event}:${d.diveCode}` === selectedKey)
        .reverse()
        .map((d) => ({ date: d.date, total: d.totalScore }))
    : [];
  // Um ponto por dia: a melhor nota do dia (mais legível no gráfico).
  const daily = new Map<string, number>();
  for (const p of series) daily.set(p.date, Math.max(daily.get(p.date) ?? 0, p.total));
  const chartData = [...daily.entries()].map(([date, total]) => ({ date, total }));

  const last30 = dives.filter((d) => d.date >= addDays(today, -29));
  const avg30 = last30.length ? last30.reduce((a, d) => a + d.totalScore, 0) / last30.length : null;
  const prev30 = dives.filter((d) => d.date >= addDays(today, -59) && d.date < addDays(today, -29));
  const avgPrev = prev30.length ? prev30.reduce((a, d) => a + d.totalScore, 0) / prev30.length : null;
  const defaultEvent = profile.diveEvents[0] ?? "trampolim_3m";

  return (
    <div>
      <PageHeader eyebrow="Evolução" title="Saltos" subtitle="Registre as notas dos saltos em treinos, simulados e competições. O app calcula a nota com as regras oficiais de descarte." />
      <EvoNav />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Saltos (30 dias)" value={last30.length} delta={prev30.length || last30.length ? { value: last30.length - prev30.length, label: "vs. 30 dias anteriores" } : null} />
        <StatTile
          label="Média por salto (30 dias)"
          value={avg30 !== null ? formatScore(avg30) : "—"}
          delta={avg30 !== null && avgPrev !== null ? { value: Math.round((avg30 - avgPrev) * 100) / 100, label: "vs. 30 dias anteriores", format: (v) => formatScore(Math.abs(v)) } : null}
        />
        <StatTile label="Saltos diferentes" value={diveStats.length} />
        <StatTile label="Total registrado" value={dives.length} />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader label="Registrar" title="Nota de salto" />
          <CardBody>
            <DiveForm today={today} defaultEvent={defaultEvent} lastDifficulty={lastDifficulty} competitions={competitions.map((c) => ({ id: c.id, name: c.name, startDate: c.startDate }))} />
          </CardBody>
        </Card>

        <div className="space-y-4 lg:col-span-7">
          <Card>
            <CardHeader label="Evolução por salto" title={selected ? `${selected.code} · ${DIVE_EVENT_LABEL[selected.event] ?? selected.event}` : "Sem registros"} />
            <CardBody>
              {selected ? (
                <>
                  <Suspense>
                    <ParamSelect
                      param="salto"
                      value={selectedKey ?? ""}
                      label="Escolha o salto"
                      options={diveStats.map((s) => ({ value: s.key, label: `${s.code} · ${DIVE_EVENT_LABEL[s.event] ?? s.event} (${s.count})` }))}
                      className="mb-2 max-w-md"
                    />
                  </Suspense>
                  <p className="mb-4 text-xs text-muted">
                    {parseDiveCode(selected.code)?.description} · melhor {formatScore(selected.best)} · média {formatScore(selected.sum / selected.count)}
                  </p>
                  {chartData.length >= 2 ? (
                    <LineSeries data={chartData} xKey="date" xFormat="dateShort" series={[{ key: "total", label: "Melhor nota do dia" }]} format="score" unit="pts" tableCaption={`Notas do ${selected.code} por dia`} />
                  ) : (
                    <p className="rounded-2xl bg-surface-2 px-4 py-6 text-center text-sm text-muted">Registre este salto em pelo menos dois dias para ver a linha de evolução.</p>
                  )}
                </>
              ) : (
                <EmptyState compact title="Nenhum salto registrado" description="Comece registrando as notas do próximo treino ou simulado." />
              )}
            </CardBody>
          </Card>

          {diveStats.length > 0 && (
            <Card>
              <CardHeader label="Recordes por salto" title="Melhores notas" />
              <CardBody className="pt-2">
                <ul className="divide-y divide-line">
                  {[...diveStats].sort((a, b) => b.best - a.best).slice(0, 12).map((s) => (
                    <li key={s.key} className="flex items-center gap-3 py-2.5">
                      <span className="num w-16 shrink-0 text-lg font-bold text-fg">{s.code}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs text-muted">{parseDiveCode(s.code)?.description}</span>
                        <span className="block text-[11px] text-dim">
                          {DIVE_EVENT_LABEL[s.event] ?? s.event} · {s.count} {s.count === 1 ? "registro" : "registros"}
                        </span>
                      </span>
                      <span className="num shrink-0 text-xl font-bold text-fg">{formatScore(s.best)}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </div>
      </div>

      {dives.length > 0 && (
        <Card className="mt-4">
          <CardHeader label="Últimos registros" title={`${Math.min(dives.length, 40)} mais recentes`} />
          <CardBody className="pt-2">
            <ul className="divide-y divide-line">
              {dives.slice(0, 40).map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-12 shrink-0 text-xs tabular-nums text-dim">{formatDateShort(d.date)}</span>
                  <span className="num w-16 shrink-0 text-lg font-bold text-fg">{d.diveCode}</span>
                  <span className="min-w-0 flex-1 text-xs text-muted">
                    <span className="block truncate">
                      {CONTEXT_LABEL[d.context] ?? d.context} · {DIVE_EVENT_LABEL[d.event] ?? d.event} · GD {formatScore(d.difficulty)}
                    </span>
                    {d.judgeScores.length > 0 && <span className="block truncate text-dim">Notas: {d.judgeScores.map((s) => s.toLocaleString("pt-BR")).join(" · ")}</span>}
                    {d.notes && <span className="block truncate text-dim">{d.notes}</span>}
                  </span>
                  <span className="num shrink-0 text-lg font-semibold text-fg">{formatScore(d.totalScore)}</span>
                  <ConfirmButton action={deleteDive.bind(null, d.id)} size="icon-sm" confirmLabel="Remover?" ariaLabel={`Remover ${d.diveCode} de ${formatDateShort(d.date)}`}>
                    <Trash2 className="size-4" />
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
