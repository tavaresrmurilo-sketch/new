import { Bell, Droplet, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { BarDatum } from "@/components/charts/bar-series";
import { BarSeries } from "@/components/charts/lazy";
import { StatTile } from "@/components/charts/stat-tile";
import { LiveWaterGlass } from "@/components/features/water-glass";
import { WaterTracker } from "@/components/features/water-tracker";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getHydrationByDay, getHydrationLogs } from "@/lib/data/recovery";
import { addDays, formatDateShort, weekdayOf, weekdayShort } from "@/lib/dates";
import { goalStreak, waterGoalRange } from "@/lib/hydration";
import { deleteWater } from "../../recuperacao/actions";
import { WaterCustomForm } from "../../recuperacao/_components/recovery-forms";
import { NutriNav } from "../_components/nutri-nav";
import { WaterSettingsForm } from "../_components/water-settings-form";

export const metadata: Metadata = { title: "Hidratação" };

const liters = (ml: number) => (ml / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export default async function WaterPage() {
  const { user, profile, today, tz, age } = await getContext();
  const start30 = addDays(today, -29);
  const [logs, byDay] = await Promise.all([getHydrationLogs(user.id, today), getHydrationByDay(user.id, start30, today)]);
  const goal = profile.hydrationGoalMl;
  const total = byDay.get(today) ?? 0;
  const days30 = Array.from({ length: 30 }, (_, i) => addDays(start30, i));
  const days7 = days30.slice(-7);
  const week = days7.map((d) => byDay.get(d) ?? 0);
  const weekAvg = Math.round(week.reduce((a, b) => a + b, 0) / 7);
  const metIn30 = days30.filter((d) => (byDay.get(d) ?? 0) >= goal).length;
  const streak = goalStreak(byDay, goal, days30);
  const timeOf = (d: Date) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(d);
  const prefs = profile.notificationPrefs;

  return (
    <div>
      <PageHeader eyebrow="Nutrição" title="Hidratação" subtitle="Registre em um toque ou por voz, acompanhe a semana e ajuste a meta e os seus recipientes." />
      <NutriNav />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader label="Hoje" title={`Meta: ${liters(goal)} L`} icon={<Droplet className="size-3.5" />} />
          <CardBody>
            <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
              <LiveWaterGlass total={total} goal={goal} size={190} />
              <div>
                <WaterTracker total={total} goal={goal} containers={profile.waterContainers} showGlass={false} />
                <div className="mt-4">
                  <WaterCustomForm />
                </div>
              </div>
            </div>
            {logs.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2" aria-label="Registros de hoje">
                {logs.map((w) => (
                  <li key={w.id} className="flex items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pl-3 pr-1 text-xs text-muted">
                    <span className="num font-semibold text-fg">{w.amountMl} ml</span>
                    <span>· {timeOf(w.createdAt)}</span>
                    <ConfirmButton action={deleteWater.bind(null, w.id)} size="icon-sm" confirmLabel="Remover?" ariaLabel={`Remover ${w.amountMl} ml das ${timeOf(w.createdAt)}`} className="relative size-7 before:absolute before:-inset-2 before:content-['']">
                      <Trash2 className="size-3.5" />
                    </ConfirmButton>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <div className="space-y-4 lg:col-span-5">
          <div className="grid grid-cols-3 gap-3">
            <StatTile label="Média 7 dias" value={liters(weekAvg)} unit="L" />
            <StatTile label="Meta batida" value={metIn30} unit="/ 30 dias" />
            <StatTile label="Sequência" value={streak} unit={streak === 1 ? "dia" : "dias"} />
          </div>
          <Card>
            <CardHeader label="Últimos 7 dias" title="Litros por dia" />
            <CardBody>
              <BarSeries
                data={days7.map((d, i): BarDatum => ({ label: d === today ? "Hoje" : weekdayShort(weekdayOf(d)), value: Math.round((week[i] / 1000) * 10) / 10, full: formatDateShort(d), emphasis: d === today }))}
                line={{ y: goal / 1000, label: `Meta de ${liters(goal)} L` }}
                format="decimal"
                unit=" L"
                height={170}
                emphasisMode
                tableCaption="Água por dia, em litros"
              />
            </CardBody>
          </Card>
        </div>

        <Card className="lg:col-span-7">
          <CardHeader label="Ajustes" title="Meta e recipientes" />
          <CardBody>
            <WaterSettingsForm goal={goal} containers={profile.waterContainers} range={waterGoalRange(age)} />
          </CardBody>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader label="Lembretes" title={prefs.hydration ? `A cada ${Math.round(prefs.hydrationIntervalMin / 60 * 10) / 10} h, se precisar` : "Desligados"} icon={<Bell className="size-3.5" />} />
          <CardBody>
            <p className="text-sm leading-relaxed text-muted">
              O lembrete só chega quando você está abaixo do esperado para o horário, entre 1h30 depois de acordar e 1h30 antes de dormir — nunca de madrugada.
            </p>
            <Link href="/ajustes#notificacoes" className="mt-2 inline-flex min-h-10 items-center text-sm font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
              Ajustar lembretes
            </Link>
          </CardBody>
        </Card>
      </div>
      <p className="mt-6 text-[11px] leading-relaxed text-dim">A meta é uma referência geral, não uma prescrição. Pessoas com problemas renais, cardíacos ou orientação médica de restrição de líquidos devem seguir a recomendação do profissional que as acompanha.</p>
    </div>
  );
}
