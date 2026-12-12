import { Dumbbell } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BarSeries } from "@/components/charts/bar-series";
import { LineSeries } from "@/components/charts/line-series";
import { StatTile } from "@/components/charts/stat-tile";
import { ParamSelect } from "@/components/features/param-select";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getExerciseHistory, getLoggedExercises, getSessionsBetween, getStrengthBests } from "@/lib/data/training";
import { addDays, formatDateBr, formatDateShort, formatDayMonth, startOfWeek } from "@/lib/dates";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { formatRecord, parseStoredRecords, RECORD_LABEL } from "@/lib/training/records";
import { TreinoNav } from "../_components/treino-nav";

export const metadata: Metadata = { title: "Evolução de força" };

const WEEKS = 12;
const kg = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

export default async function StrengthProgressPage({ searchParams }: PageProps<"/treino/evolucao">) {
  const sp = await searchParams;
  const { user, profile, today } = await getContext();
  const currentWeek = startOfWeek(today);
  const firstWeek = addDays(currentWeek, -7 * (WEEKS - 1));
  const [logged, sessions, bests] = await Promise.all([
    getLoggedExercises(user.id),
    getSessionsBetween(user.id, firstWeek, today),
    getStrengthBests(user.id),
  ]);
  const selectedId = typeof sp.e === "string" && logged.some((l) => l.id === sp.e) ? sp.e : logged[0]?.id;
  const history = selectedId ? await getExerciseHistory(user.id, selectedId) : [];
  const selected = logged.find((l) => l.id === selectedId);

  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(firstWeek, i * 7));
  const perWeek = weeks.map((ws) => {
    const inWeek = sessions.filter((s) => startOfWeek(s.date) === ws);
    return { ws, count: inWeek.length, volume: inWeek.reduce((a, s) => a + s.summary.volumeKg, 0) };
  });
  const thisWeek = perWeek[perWeek.length - 1];
  const lastWeek = perWeek[perWeek.length - 2];
  const daysIntoWeek = Math.min(7, Math.max(1, (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${currentWeek}T12:00:00Z`).getTime()) / 86400000 + 1));
  const lastWeekSamePeriod = sessions.filter((s) => s.date >= addDays(currentWeek, -7) && s.date <= addDays(currentWeek, -7 + daysIntoWeek - 1));
  const hasLoad = history.some((p) => p.bestLoad > 0);
  // Recordes guardados em cada treino concluído (mais recentes primeiro).
  const recentRecords = sessions.flatMap((s) => parseStoredRecords(s.records).map((r) => ({ ...r, date: s.date, sessionId: s.id })));
  const firstPoint = history.find((p) => p.e1rm > 0);
  const lastPoint = [...history].reverse().find((p) => p.e1rm > 0);
  const e1rmChange = firstPoint && lastPoint && firstPoint.date !== lastPoint.date ? Math.round((lastPoint.e1rm - firstPoint.e1rm) * 10) / 10 : null;

  return (
    <div>
      <PageHeader eyebrow="Treino" title="Evolução de força" subtitle="Carga, volume e frequência a partir dos seus registros. Progrida aos poucos e com supervisão." />
      <TreinoNav />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Treinos nesta semana"
          value={thisWeek.count}
          unit={`/ ${profile.gymDays.length}`}
          delta={{ value: thisWeek.count - lastWeekSamePeriod.length, label: "vs. mesmo período da semana passada" }}
        />
        <StatTile
          label="Volume nesta semana"
          value={thisWeek.volume > 0 ? thisWeek.volume.toLocaleString("pt-BR") : "0"}
          unit="kg"
          delta={
            lastWeekSamePeriod.length || thisWeek.volume
              ? { value: thisWeek.volume - lastWeekSamePeriod.reduce((a, s) => a + s.summary.volumeKg, 0), label: "vs. mesmo período da semana passada", format: (v) => `${kg(Math.abs(v))} kg` }
              : null
          }
        />
        <StatTile label="Semana passada" value={lastWeek.count} unit={lastWeek.count === 1 ? "treino" : "treinos"} hint={lastWeek.volume > 0 ? `${lastWeek.volume.toLocaleString("pt-BR")} kg de volume` : undefined} />
        <StatTile label={`Últimas ${WEEKS} semanas`} value={sessions.length} unit={sessions.length === 1 ? "treino" : "treinos"} />
      </div>

      {logged.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Dumbbell />}
            title="Ainda sem dados de força"
            description="Conclua treinos marcando as séries com carga e repetições. Os gráficos aparecem a partir do primeiro registro."
            action={<LinkButton href="/treino">Ir para o treino de hoje</LinkButton>}
          />
        </Card>
      ) : (
        <Card className="mb-4">
          <CardHeader label="Progresso por exercício" title={selected?.name} />
          <CardBody>
            <Suspense>
              <ParamSelect
                param="e"
                value={selectedId ?? ""}
                label="Escolha o exercício"
                options={logged.map((l) => ({ value: l.id, label: `${l.name} · ${MUSCLE_GROUP_LABEL[l.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? l.muscleGroup} (${l.sessions})` }))}
                className="mb-5 max-w-md"
              />
            </Suspense>
            {hasLoad ? (
              <>
                {e1rmChange !== null && firstPoint && (
                  <p className="mb-4 text-sm text-muted">
                    {e1rmChange > 0 ? (
                      <>
                        1RM estimado subiu <span className="font-semibold text-ok">+{kg(e1rmChange)} kg</span> desde {formatDateBr(firstPoint.date)}.
                      </>
                    ) : e1rmChange < 0 ? (
                      <>
                        1RM estimado está <span className="font-semibold text-fg">{kg(Math.abs(e1rmChange))} kg</span> abaixo do registro de {formatDateBr(firstPoint.date)}. Oscilações são normais: sono, recuperação e técnica contam.
                      </>
                    ) : (
                      <>1RM estimado estável desde {formatDateBr(firstPoint.date)}.</>
                    )}
                  </p>
                )}
                <LineSeries
                  data={history.map((p) => ({ date: p.date, bestLoad: p.bestLoad || null, e1rm: p.e1rm || null }))}
                  xKey="date"
                  xFormat="dateShort"
                  series={[
                    { key: "bestLoad", label: "Maior carga da sessão" },
                    { key: "e1rm", label: "1RM estimado (referência)" },
                  ]}
                  format="kg"
                  unit="kg"
                  height={240}
                  tableCaption={`Cargas por sessão — ${selected?.name ?? "exercício"}`}
                />
              </>
            ) : (
              <BarSeries
                data={history.map((p) => ({ label: formatDateShort(p.date), value: p.bestReps, full: formatDateBr(p.date) }))}
                unit="reps"
                tableCaption={`Melhores repetições por sessão — ${selected?.name ?? "exercício"}`}
              />
            )}
            <p className="mt-4 text-xs leading-relaxed text-dim">
              O 1RM estimado (fórmula de Epley) é só uma referência de progresso calculada das suas séries. Não faça testes de carga máxima sem a supervisão de um profissional.
            </p>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader label="Volume semanal" title="Carga × repetições" />
          <CardBody>
            <BarSeries
              data={perWeek.map((w) => ({ label: formatDayMonth(w.ws), value: w.volume, full: `Semana de ${formatDateShort(w.ws)}`, emphasis: w.ws === currentWeek }))}
              emphasisMode
              unit="kg"
              format="int"
              axisFormat="kgCompact"
              tableCaption="Volume por semana (kg)"
            />
            <p className="mt-2 text-[11px] text-muted">Semana atual em destaque. Aumentos graduais de volume reduzem o risco de lesão.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Frequência" title="Treinos por semana" />
          <CardBody>
            <BarSeries
              data={perWeek.map((w) => ({ label: formatDayMonth(w.ws), value: w.count, full: `Semana de ${formatDateShort(w.ws)}`, emphasis: w.ws === currentWeek }))}
              emphasisMode
              line={{ y: profile.gymDays.length, label: "Planejado" }}
              tableCaption="Treinos concluídos por semana"
            />
            <p className="mt-2 flex items-center gap-2 text-[11px] text-muted">
              <span className="inline-block h-px w-4 bg-muted" aria-hidden /> Planejado: {profile.gymDays.length} por semana
            </p>
          </CardBody>
        </Card>
      </div>

      {recentRecords.length > 0 && (
        <Card className="mt-4">
          <CardHeader label="Recordes pessoais" title={`Batidos nas últimas ${WEEKS} semanas`} />
          <CardBody className="pt-2">
            <ul className="divide-y divide-line">
              {recentRecords.slice(0, 12).map((r) => (
                <li key={`${r.sessionId}-${r.exerciseId}-${r.kind}`} className="flex items-baseline justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] text-fg">{r.name}</p>
                    <p className="mt-0.5 text-xs text-dim">
                      {RECORD_LABEL[r.kind]} · {formatDateShort(r.date)}
                    </p>
                  </div>
                  <p className="num shrink-0 text-right text-[15px] font-semibold tabular-nums text-fg">{formatRecord(r)}</p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      {bests.length > 0 && (
        <Card className="mt-4">
          <CardHeader label="Recordes de força" title="Melhor série por exercício" />
          <CardBody className="pt-2">
            <ul className="divide-y divide-line">
              {bests.map((b) => (
                <li key={b.exerciseId} className="flex items-baseline justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] text-fg">{b.name}</p>
                    <p className="mt-0.5 text-xs text-dim">
                      1RM est. {kg(b.e1rm)} kg · {formatDateShort(b.date)}
                    </p>
                  </div>
                  <p className="num shrink-0 text-lg font-bold tabular-nums text-fg">
                    {kg(b.bestLoad)} kg <span className="text-muted">× {b.reps}</span>
                  </p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
