import { AlertTriangle, BedDouble, Bell, Droplet, Dumbbell, HeartPulse, Moon, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarSeries } from "@/components/charts/bar-series";
import { LineSeries } from "@/components/charts/line-series";
import { CheckinForm } from "@/components/features/checkin-form";
import { ReadinessBreakdown, ReadinessRing } from "@/components/features/readiness-view";
import { SleepForm } from "@/components/features/sleep-form";
import { WaterTracker } from "@/components/features/water-tracker";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getRestDaysBetween } from "@/lib/data/agenda";
import { getCheckin, getHydrationByDay, getHydrationLogs, getReadiness, getReadinessSeries, getSleepFor } from "@/lib/data/recovery";
import { addDays, eachDay, formatDateShort, formatDuration, relativeDayLabel, weekdayOf, weekdayShort } from "@/lib/dates";
import { deleteWater, removeRestDay } from "./actions";
import { RecNav } from "./_components/rec-nav";
import { RestDayForm, WaterCustomForm } from "./_components/recovery-forms";

export const metadata: Metadata = { title: "Recuperação" };

export default async function RecoveryPage() {
  const { user, profile, today, sleep } = await getContext();
  const weekEnd = addDays(today, 6);
  const [{ readiness, hasCheckin, hasSleep }, checkin, lastNight, waterLogs, hydration, series, rests, pastRests] = await Promise.all([
    getReadiness(user.id, today, sleep.min),
    getCheckin(user.id, today),
    getSleepFor(user.id, today),
    getHydrationLogs(user.id, today),
    getHydrationByDay(user.id, addDays(today, -6), today),
    getReadinessSeries(user.id, addDays(today, -13), today, sleep.min),
    getRestDaysBetween(user.id, today, weekEnd),
    getRestDaysBetween(user.id, addDays(today, -6), addDays(today, -1)),
  ]);
  const waterTotal = waterLogs.reduce((sum, w) => sum + w.amountMl, 0);
  const tz = profile.timezone;
  const timeOf = (d: Date) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(d);

  const hydrationData = eachDay(addDays(today, -6), today).map((d) => ({
    label: weekdayShort(weekdayOf(d)),
    value: hydration.has(d) ? Math.round(((hydration.get(d) as number) / 1000) * 10) / 10 : null,
    full: formatDateShort(d),
    emphasis: d === today,
  }));
  const readinessData = series.filter((s) => s.score !== null).map((s) => ({ date: s.date, score: s.score }));

  const restByDate = new Map(rests.map((r) => [r.date, r]));
  const nextDays = eachDay(today, weekEnd).map((d) => {
    const rest = restByDate.get(d) ?? null;
    const gym = profile.gymDays.includes(weekdayOf(d)) && !rest;
    return { date: d, rest, gym };
  });
  const fullRestAhead = nextDays.filter((d) => d.rest?.type === "total").length;
  const gymAhead = nextDays.filter((d) => d.gym).length;
  const painToday = Boolean(checkin?.pain);

  return (
    <div>
      <PageHeader eyebrow="Recuperação" title="Sono e recuperação" subtitle="Treino bom depende de descanso bom. Registre como você está e acompanhe sono, água e dias de descanso." />
      <RecNav />

      {painToday && (
        <div className="mb-4 flex gap-3 rounded-card border border-danger-line bg-danger-soft p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" />
          <div className="text-sm leading-relaxed">
            <p className="font-semibold text-fg">Você registrou dor hoje</p>
            <p className="text-muted">
              Não treine com dor. Descanse e procure um profissional de saúde se continuar.{checkin?.painNotes ? ` Anotação: “${checkin.painNotes}”.` : ""}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            label="Prontidão de hoje"
            icon={<HeartPulse className="size-3.5" />}
            action={
              <SheetButton title="Check-in de hoje" label={hasCheckin ? "Atualizar" : "Fazer check-in"} variant={hasCheckin ? "secondary" : "primary"} size="sm">
                <CheckinForm
                  defaults={checkin ? { energy: checkin.energy, soreness: checkin.soreness, mood: checkin.mood, stress: checkin.stress, pain: checkin.pain, painNotes: checkin.painNotes, notes: checkin.notes } : null}
                />
              </SheetButton>
            }
          />
          <CardBody>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <ReadinessRing readiness={readiness} size={128} />
              <div className="min-w-0 flex-1">
                {readiness.score === null ? (
                  <p className="text-sm leading-relaxed text-muted">
                    {hasSleep ? "Faça o check-in (energia, dor muscular, humor e estresse) para calcular a prontidão." : "Registre o sono da noite e faça o check-in para calcular a prontidão do dia."}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {readiness.recommendations.map((r) => (
                      <li key={r} className="flex gap-2.5 text-sm leading-relaxed text-fg/90">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                        {r}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <ReadinessBreakdown readiness={readiness} className="mt-5 border-t border-line pt-4" />
            <p className="mt-3 text-[11px] leading-relaxed text-dim">
              Nota de 0 a 100 feita só com o que você registrou (sono de hoje e check-in). É um guia para o dia, não um diagnóstico.
            </p>
          </CardBody>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            label="Sono desta noite"
            icon={<Moon className="size-3.5" />}
            href="/recuperacao/sono"
            hrefLabel="Histórico"
          />
          <CardBody>
            {lastNight ? (
              <div>
                <p className="num text-4xl font-bold leading-none text-fg">{formatDuration(lastNight.durationMin)}</p>
                <p className="mt-2 text-sm text-muted">
                  {lastNight.bedtime} → {lastNight.wakeTime} · qualidade {lastNight.quality}/5
                </p>
                <Badge tone={lastNight.durationMin >= sleep.min * 60 ? "ok" : "warn"} className="mt-3">
                  {lastNight.durationMin >= sleep.min * 60 ? `Dentro da referência (${sleep.min} a ${sleep.max} h)` : `Abaixo de ${sleep.min} h`}
                </Badge>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-muted">Ainda não registrado. Leva 10 segundos e entra na prontidão do dia.</p>
            )}
            <SheetButton title="Como foi sua noite?" label={lastNight ? "Editar" : "Registrar sono"} variant={lastNight ? "secondary" : "primary"} size="sm" className="mt-4">
              <SleepForm
                date={today}
                maxDate={today}
                defaults={lastNight ? { bedtime: lastNight.bedtime, wakeTime: lastNight.wakeTime, quality: lastNight.quality, notes: lastNight.notes } : { bedtime: profile.sleepTime, wakeTime: profile.wakeTime }}
              />
            </SheetButton>
            <p className="mt-4 border-t border-line pt-3 text-xs text-dim">
              Horários planejados: dormir {profile.sleepTime} · acordar {profile.wakeTime}.{" "}
              <Link href="/ajustes#rotina" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                Ajustar
              </Link>
            </p>
          </CardBody>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader label="Hidratação" icon={<Droplet className="size-3.5" />} action={<Link href="/ajustes#notificacoes" className="-my-2 inline-flex min-h-9 items-center gap-1 rounded-xl px-2 text-xs font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright"><Bell className="size-3.5" /> Lembretes</Link>} />
          <CardBody>
            <WaterTracker total={waterTotal} goal={profile.hydrationGoalMl} containers={profile.waterContainers} />
            <div className="mt-4">
              <WaterCustomForm />
            </div>
            {waterLogs.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {waterLogs.map((w) => (
                  <li key={w.id} className="flex items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pl-3 pr-1 text-xs text-muted">
                    <span className="num font-semibold text-fg">{w.amountMl} ml</span>
                    <span>· {timeOf(w.createdAt)}</span>
                    <ConfirmButton action={deleteWater.bind(null, w.id)} size="icon-sm" confirmLabel="Remover?" ariaLabel={`Remover ${w.amountMl} ml das ${timeOf(w.createdAt)}`} className="size-7">
                      <Trash2 className="size-3.5" />
                    </ConfirmButton>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-6 border-t border-line pt-4">
              <p className="mb-2 text-xs font-semibold text-muted">Últimos 7 dias (litros)</p>
              <BarSeries
                data={hydrationData}
                line={{ y: profile.hydrationGoalMl / 1000, label: `Meta de ${(profile.hydrationGoalMl / 1000).toLocaleString("pt-BR")} L` }}
                format="decimal"
                unit=" L"
                height={170}
                emphasisMode
                tableCaption="Água por dia, em litros"
              />
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader label="Próximos 7 dias" title="Treinos e descanso" icon={<BedDouble className="size-3.5" />} />
          <CardBody>
            <ul className="divide-y divide-line">
              {nextDays.map((d) => (
                <li key={d.date} className="flex items-center gap-3 py-2.5">
                  <div className="w-28 shrink-0">
                    <p className="text-sm font-semibold text-fg">{relativeDayLabel(d.date, today)}</p>
                    <p className="text-[11px] text-dim">{formatDateShort(d.date)}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    {d.rest ? (
                      <Badge tone="ok">
                        <BedDouble className="size-3" /> Descanso {d.rest.type === "ativo" ? "ativo" : "total"}
                      </Badge>
                    ) : d.gym ? (
                      <Badge tone="accent">
                        <Dumbbell className="size-3" /> Treino {profile.gymTime}
                      </Badge>
                    ) : (
                      <span className="text-xs text-dim">Sem academia</span>
                    )}
                    {d.rest?.notes && <p className="mt-1 truncate text-[11px] text-dim">{d.rest.notes}</p>}
                  </div>
                  {d.rest ? (
                    <ConfirmButton action={removeRestDay.bind(null, d.rest.id)} size="sm" confirmLabel="Remover?" ariaLabel={`Remover descanso de ${formatDateShort(d.date)}`}>
                      Remover
                    </ConfirmButton>
                  ) : (
                    <SheetButton title="Marcar descanso" label="Descansar" variant="ghost" size="sm" ariaLabel={`Descansar em ${formatDateShort(d.date)}`}>
                      <RestDayForm date={d.date} minDate={today} />
                    </SheetButton>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-2xl bg-surface-2 px-4 py-3 text-xs leading-relaxed text-muted">
              {fullRestAhead > 0
                ? `${gymAhead} ${gymAhead === 1 ? "dia" : "dias"} de treino e ${fullRestAhead} de descanso total na próxima semana.`
                : `${gymAhead} ${gymAhead === 1 ? "dia" : "dias"} de treino pela frente. Reserve pelo menos um dia de descanso total por semana — é nele que o corpo se adapta ao treino.`}
              {pastRests.length > 0 && ` Nos últimos 6 dias você marcou ${pastRests.length} ${pastRests.length === 1 ? "descanso" : "descansos"}.`}
            </p>
          </CardBody>
        </Card>

        <Card className="lg:col-span-12">
          <CardHeader label="Tendência" title="Prontidão nos últimos 14 dias" />
          <CardBody>
            {readinessData.length < 2 ? (
              <p className="text-sm text-muted">Com check-ins e sono registrados em pelo menos dois dias, a tendência aparece aqui.</p>
            ) : (
              <LineSeries data={readinessData} xKey="date" xFormat="dayMonth" series={[{ key: "score", label: "Prontidão" }]} format="int" yDomain={[0, 100]} band={{ from: 75, to: 100, label: "Faixa alta (75+)" }} height={200} tableCaption="Prontidão por dia" />
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
