import { Activity, MousePointerClick, ShieldCheck, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import { BarSeries } from "@/components/charts/bar-series";
import { LineSeries } from "@/components/charts/line-series";
import { StatTile } from "@/components/charts/stat-tile";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { openIncidents } from "@/lib/admin/incidents";
import { activeByDay, landingSummary, overview, retentionCohorts, signupsByDay, topFeatures } from "@/lib/admin/metrics";
import { formatDayMonth } from "@/lib/dates";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Visão geral" };
export const dynamic = "force-dynamic";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export default async function AdminOverviewPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await requireAdmin();
  const [o, signups, active, cohorts, features, landing, incidents] = await Promise.all([
    overview(),
    signupsByDay(30),
    activeByDay(30),
    retentionCohorts(6, 4),
    topFeatures(30),
    landingSummary(30),
    openIncidents(),
  ]);
  const activity = active.map((d, i) => ({ date: d.date, ativos: d.value, cadastros: signups[i]?.value ?? 0 }));
  const maxUses = Math.max(1, ...features.map((f) => f.uses));
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Visão geral" subtitle="Indicadores agregados do app. Nenhum dado de saúde, conversa ou anotação aparece aqui." />
      {incidents.length > 0 && (
        <Link href="/admin/sistema#incidentes" className="flex items-center gap-3 rounded-card border border-danger-line bg-danger-soft px-4 py-3 text-sm font-semibold text-fg" role="alert">
          {incidents.length === 1 ? `Incidente aberto: ${incidents[0]!.title}` : `${incidents.length} incidentes abertos`} — ver em Sistema
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Usuários" value={o.totalUsers.toLocaleString("pt-BR")} icon={<Users className="size-3.5" />} hint={`${o.newLast7} novos em 7 dias`} />
        <StatTile label="Ativos agora" value={o.activeNow.toLocaleString("pt-BR")} icon={<Activity className="size-3.5" />} hint="Últimos 10 minutos" />
        <StatTile label="Ativos hoje (DAU)" value={o.dau.toLocaleString("pt-BR")} hint={`${o.wau} na semana · ${o.mau} no mês (MAU)`} />
        <StatTile label="Cadastros em 30 dias" value={o.newLast30.toLocaleString("pt-BR")} icon={<UserPlus className="size-3.5" />} hint={o.mau > 0 ? `Engajamento DAU/MAU: ${pct(o.dau / o.mau)}` : undefined} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="E-mails confirmados" value={pct(o.totalUsers ? o.verified / o.totalUsers : null)} icon={<ShieldCheck className="size-3.5" />} hint={`${o.verified} contas`} />
        <StatTile label="Menores de 18" value={o.minors.toLocaleString("pt-BR")} hint="Com proteções próprias" />
        <StatTile label="Premium" value={o.premium.toLocaleString("pt-BR")} hint="Sem cobrança ativa" />
        <StatTile label="Suspensas" value={o.suspended.toLocaleString("pt-BR")} hint={`${o.admins} ${o.admins === 1 ? "administrador" : "administradores"}`} />
      </div>

      <Card>
        <CardHeader label="Últimos 30 dias" title="Página inicial e origem dos cadastros" />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Visitas à página inicial" value={landing.views.toLocaleString("pt-BR")} hint="Uma por aba do navegador" />
            <StatTile label="Cliques em “Criar conta”" value={landing.ctaClicks.toLocaleString("pt-BR")} icon={<MousePointerClick className="size-3.5" />} hint={`${pct(landing.clickRate)} das visitas`} />
            <StatTile label="Cadastros" value={landing.signups.toLocaleString("pt-BR")} icon={<UserPlus className="size-3.5" />} hint="Contas reais no período" />
            <StatTile label="Conversão" value={pct(landing.conversion)} hint="Cadastros ÷ visitas" />
          </div>
          {landing.sources.length === 0 ? (
            <p className="text-sm text-muted">Ainda sem visitas ou cadastros registrados.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-sm">
                <caption className="sr-only">Visitas e cadastros por origem nos últimos 30 dias</caption>
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-dim">
                    <th className="pb-2 font-semibold">Origem</th>
                    <th className="pb-2 text-right font-semibold">Visitas</th>
                    <th className="pb-2 text-right font-semibold">Cadastros</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {landing.sources.map((s) => (
                    <tr key={s.source ?? "sem-origem"}>
                      <td className="py-2 text-fg">{s.label}</td>
                      <td className="py-2 text-right tabular-nums text-muted">{s.views.toLocaleString("pt-BR")}</td>
                      <td className="py-2 text-right tabular-nums text-muted">{s.signups.toLocaleString("pt-BR")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-dim">
            Contagens anônimas, sem cookies de terceiros e sem guardar IP. A origem é só uma categoria (ex.: Google, WhatsApp, indicação), guardada num cookie do
            próprio app até o cadastro.
          </p>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader label="Últimos 30 dias" title="Pessoas ativas e cadastros por dia" />
          <CardBody>
            <LineSeries
              data={activity}
              xKey="date"
              xFormat="dayMonth"
              series={[
                { key: "ativos", label: "Ativos no dia" },
                { key: "cadastros", label: "Cadastros" },
              ]}
              format="int"
              tableCaption="Pessoas ativas e cadastros por dia nos últimos 30 dias"
              yDomain={[0, "auto"]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Últimos 30 dias" title="Crescimento de cadastros" />
          <CardBody>
            <BarSeries
              data={signups.map((d) => ({ label: formatDayMonth(d.date), value: d.value, full: formatDayMonth(d.date) }))}
              tableCaption="Cadastros por dia nos últimos 30 dias"
            />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader label="Retenção" title="Quem volta nas semanas seguintes ao cadastro" />
          <CardBody>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] text-sm">
                <caption className="sr-only">Retenção semanal por semana de cadastro</caption>
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-dim">
                    <th className="pb-2 font-semibold">Semana do cadastro</th>
                    <th className="pb-2 text-right font-semibold">Pessoas</th>
                    {[1, 2, 3, 4].map((w) => (
                      <th key={w} className="pb-2 text-right font-semibold">
                        Sem. {w}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {cohorts.map((c) => (
                    <tr key={c.week}>
                      <td className="py-2 text-fg">{formatDayMonth(c.week)}</td>
                      <td className="py-2 text-right tabular-nums text-muted">{c.size}</td>
                      {c.retention.map((r, i) => (
                        <td key={i} className="py-2 text-right tabular-nums">
                          {r === null ? (
                            <span className="text-dim">—</span>
                          ) : (
                            <span className="rounded-md px-1.5 py-0.5 text-fg" style={{ background: `rgb(15 91 208 / ${0.06 + r * 0.32})` }}>
                              {pct(r)}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-dim">“—”: semana ainda em andamento ou sem cadastros naquela semana.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Últimos 30 dias" title="Funcionalidades mais usadas" />
          <CardBody>
            {features.length === 0 ? (
              <p className="text-sm text-muted">Ainda sem uso registrado.</p>
            ) : (
              <ul className="space-y-3">
                {features.map((f) => (
                  <li key={f.feature}>
                    <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-fg">{f.label}</span>
                      <span className="tabular-nums text-xs text-muted">
                        {f.uses.toLocaleString("pt-BR")} usos · {f.people} {f.people === 1 ? "pessoa" : "pessoas"}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-3" role="img" aria-label={`${f.label}: ${f.uses} usos`}>
                      <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(4, (f.uses / maxUses) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
