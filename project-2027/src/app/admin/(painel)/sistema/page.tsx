import type { Metadata } from "next";
import { BarSeries } from "@/components/charts/bar-series";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { INCIDENT_LABEL, openIncidents, resolvedIncidents, type IncidentKind } from "@/lib/admin/incidents";
import { capacity, quotas } from "@/lib/admin/consumption";
import { apiUsageSummary, costEstimate, dbStats, notificationStats, recentCronRuns, recentErrors, servicesStatus, usageByDay } from "@/lib/admin/system";
import { NOTIFICATION_CATEGORIES, type NotificationCategory } from "@/lib/notification-categories";
import { formatDayMonth } from "@/lib/dates";
import { databaseStorageBytes } from "@/lib/env";
import { allFlags, economyLevel, growthBrake } from "@/lib/flags";
import { aiAdminStatus } from "@/lib/ai/diagnostic";
import { recentEmails } from "@/lib/email/send";
import { toggleFlag } from "../../actions";
import { AiCard } from "./ai-card";
import { EmailCard } from "./email-card";
import { QuotaCard } from "./quota-card";
import { logAdminView } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Sistema" };
export const dynamic = "force-dynamic";

const STATE: Record<string, { tone: "ok" | "warn" | "danger" | "neutral"; label: string }> = {
  ok: { tone: "ok", label: "Funcionando" },
  aviso: { tone: "warn", label: "Atenção" },
  erro: { tone: "danger", label: "Com erro" },
  desligado: { tone: "neutral", label: "Não configurado" },
};

const SERVICE_LABEL: Record<string, string> = { ia: "IA", email: "E-mail", push: "Notificações", google: "Google", openfoodfacts: "Open Food Facts", banco: "Banco de dados", vercel: "Hospedagem" };
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

export default async function AdminSystemPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await logAdminView(await requireAdmin(), "viu_sistema");
  const quotaList = quotas();
  const [consumption, room, level, brake, services, stats, usage, aiDaily, cron, errors, flags, costs, incidentsOpen, incidentsDone, notifStats, emails, aiStatus, aiNeurons] = await Promise.all([
    quotaList,
    capacity(),
    economyLevel(),
    growthBrake(),
    servicesStatus(),
    dbStats(),
    apiUsageSummary(),
    usageByDay("ia", "requisicoes", 30),
    recentCronRuns(15),
    recentErrors(25),
    allFlags(),
    quotaList.then((list) => costEstimate(list)),
    openIncidents(),
    resolvedIncidents(10),
    notificationStats(7),
    recentEmails(15),
    aiAdminStatus(),
    usageByDay("ia", "neuronios", 14),
  ]);
  const storage = databaseStorageBytes();
  const minutes = (a: Date, b: Date) => Math.max(1, Math.round((b.getTime() - a.getTime()) / 60_000));
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Sistema" subtitle="Status dos serviços, e-mails, banco de dados, consumo de APIs, custos, tarefas agendadas, erros e funcionalidades." />

      <Card>
        <div id="incidentes" className="scroll-mt-28" />
        <CardHeader label="Monitoramento" title={incidentsOpen.length === 0 ? "Nenhum incidente aberto" : `${incidentsOpen.length} ${incidentsOpen.length === 1 ? "incidente aberto" : "incidentes abertos"}`} />
        <CardBody>
          <p className="mb-3 text-xs text-muted">
            A cada visita completa dos agendadores, o app confere erros do servidor, atraso dos lembretes, falhas de notificação, cotas perto do fim, e-mails, cópias de segurança e tentativas de entrar no
            painel. Um incidente abre sozinho, avisa os administradores (central de notificações e celular), avisa de novo se ficar grave e fecha quando o sinal volta ao normal.
          </p>
          {incidentsOpen.length > 0 && (
            <ul className="mb-3 space-y-2">
              {incidentsOpen.map((i) => (
                <li key={i.id} className="rounded-2xl border border-danger-line bg-danger-soft px-3 py-2 text-sm">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-fg">
                    <Badge tone={i.severity === "grave" ? "danger" : "warn"}>{i.severity === "grave" ? "Grave" : "Atenção"}</Badge>
                    {i.title}
                    <span className="text-xs font-normal text-dim">{INCIDENT_LABEL[i.kind as IncidentKind] ?? i.kind}</span>
                  </p>
                  <p className="mt-0.5 text-muted">
                    {i.detail} Aberto em {fmt.format(i.openedAt)}; visto pela última vez em {fmt.format(i.lastSeenAt)}.
                  </p>
                </li>
              ))}
            </ul>
          )}
          {incidentsDone.length > 0 ? (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">Resolvidos recentemente ({incidentsDone.length})</summary>
              <ul className="mt-2 divide-y divide-line">
                {incidentsDone.map((i) => (
                  <li key={i.id} className="py-1.5 text-xs text-muted">
                    {fmt.format(i.openedAt)} · {i.title} · durou {minutes(i.openedAt, i.resolvedAt!)} min
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            incidentsOpen.length === 0 && <p className="text-sm text-muted">Nenhum incidente registrado.</p>
          )}
        </CardBody>
      </Card>

      <QuotaCard quotas={consumption} level={level} brake={brake} capacity={room} />

      <Card>
        <CardHeader label="Agora" title="Status dos serviços" />
        <CardBody>
          <ul className="divide-y divide-line">
            {services.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center gap-3 py-2.5">
                <Badge tone={STATE[s.state].tone}>{STATE[s.state].label}</Badge>
                <span className="text-sm font-semibold text-fg">{s.name}</span>
                <span className="w-full text-xs text-muted sm:ml-auto sm:w-auto">{s.detail}</span>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <EmailCard recent={emails} />

      <AiCard status={aiStatus} daily={aiNeurons} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader label="Banco de dados" title={`${mb(stats.sizeBytes)} de ${Math.round(storage / 1024 / 1024)} MB do plano`} />
          <CardBody>
            <div className="bar-track mb-4" role="img" aria-label={`Armazenamento: ${Math.round((stats.sizeBytes / storage) * 100)}% do limite`}>
              <div className="bar-fill" style={{ width: `${Math.min(100, Math.max(2, (stats.sizeBytes / storage) * 100))}%` }} />
            </div>
            <p className="mb-3 text-xs text-muted">
              Latência: {stats.latencyMs} ms · Conexões abertas: {stats.connections}
            </p>
            <table className="w-full text-sm">
              <caption className="sr-only">Maiores tabelas</caption>
              <thead className="text-left text-xs text-dim">
                <tr>
                  <th className="pb-2 font-semibold">Tabela</th>
                  <th className="pb-2 text-right font-semibold">Linhas</th>
                  <th className="pb-2 text-right font-semibold">Tamanho</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {stats.tables.map((t) => (
                  <tr key={t.name}>
                    <td className="py-1.5 font-mono text-xs text-fg">{t.name}</td>
                    <td className="py-1.5 text-right tabular-nums text-muted">{t.rows.toLocaleString("pt-BR")}</td>
                    <td className="py-1.5 text-right tabular-nums text-muted">{mb(t.bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Consumo de APIs" title="Hoje e últimos 30 dias" />
          <CardBody>
            {usage.length === 0 ? (
              <p className="text-sm text-muted">Nenhum consumo registrado ainda.</p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Consumo de serviços externos</caption>
                <thead className="text-left text-xs text-dim">
                  <tr>
                    <th className="pb-2 font-semibold">Serviço</th>
                    <th className="pb-2 font-semibold">Medida</th>
                    <th className="pb-2 text-right font-semibold">Hoje</th>
                    <th className="pb-2 text-right font-semibold">30 dias</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {usage.map((u) => (
                    <tr key={`${u.service}-${u.metric}`}>
                      <td className="py-1.5 text-fg">{SERVICE_LABEL[u.service] ?? u.service}</td>
                      <td className="py-1.5 text-muted">{u.metric}</td>
                      <td className="py-1.5 text-right tabular-nums text-fg">{u.today.toLocaleString("pt-BR")}</td>
                      <td className="py-1.5 text-right tabular-nums text-muted">{u.last30.toLocaleString("pt-BR")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="mt-5">
              <p className="mb-2 text-xs font-semibold text-dim">Requisições de IA por dia</p>
              <BarSeries data={aiDaily.map((d) => ({ label: formatDayMonth(d.date), value: d.value }))} height={150} tableCaption="Requisições de IA por dia" />
            </div>
          </CardBody>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader label="Custos operacionais" title="Estimativa mensal (planos gratuitos)" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Custos estimados por serviço</caption>
            <thead className="border-b border-line text-left text-xs text-dim">
              <tr>
                <th className="px-4 py-3 font-semibold">Serviço</th>
                <th className="px-4 py-3 font-semibold">Plano</th>
                <th className="px-4 py-3 font-semibold">Uso</th>
                <th className="px-4 py-3 font-semibold">Limite gratuito</th>
                <th className="px-4 py-3 text-right font-semibold">Custo/mês</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {costs.map((c) => (
                <tr key={c.service}>
                  <td className="px-4 py-2.5 text-fg">
                    {c.service}
                    {c.note && <p className="text-xs text-dim">{c.note}</p>}
                  </td>
                  <td className="px-4 py-2.5 text-muted">{c.plan}</td>
                  <td className="px-4 py-2.5 text-muted">
                    {c.usage}
                    {c.share !== null && <span className={c.share > 0.8 ? "ml-1 text-warn" : "ml-1 text-dim"}>({Math.round(c.share * 100)}%)</span>}
                  </td>
                  <td className="px-4 py-2.5 text-muted">{c.limit}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-fg">{c.monthly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 pb-4 pt-2 text-xs text-dim">Limites de referência de janeiro de 2027. Confirme nos painéis de cada provedor antes de crescer.</p>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader label="Agendamentos" title="Últimas execuções" />
          <CardBody>
            {cron.length === 0 ? (
              <p className="text-sm text-muted">Nenhuma execução registrada ainda.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {cron.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                    <Badge tone={r.status === "ok" ? "ok" : r.status === "erro" ? "danger" : "neutral"}>{r.status}</Badge>
                    <span className="text-fg">{r.job}</span>
                    <span className="ml-auto text-xs text-dim">
                      {fmt.format(r.startedAt)}
                      {r.durationMs !== null ? ` · ${(r.durationMs / 1000).toFixed(1)} s` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Funcionalidades" title="Ligar e desligar sem novo deploy" />
          <CardBody>
            <ul className="divide-y divide-line">
              {flags.map((f) => (
                <li key={f.key} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-semibold text-fg">
                      {f.label} {f.locked ? <Badge>Travado</Badge> : f.enabled ? <Badge tone="ok">Ligado</Badge> : <Badge tone="danger">Desligado</Badge>}
                    </p>
                    <p className="text-xs text-muted">{f.description}</p>
                  </div>
                  {!f.locked && (
                    <ActionButton action={toggleFlag.bind(null, f.key, !f.enabled)} variant="secondary" size="sm">
                      {f.enabled ? "Desligar" : "Ligar"}
                    </ActionButton>
                  )}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader label="Últimos 7 dias" title="Central de notificações" />
        <CardBody>
          {notifStats.length === 0 ? (
            <p className="text-sm text-muted">Nenhum aviso de contas reais nos últimos 7 dias.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <caption className="sr-only">Avisos por categoria: total, entregues no celular e lidos (sem conteúdo)</caption>
                <thead className="text-left text-xs text-dim">
                  <tr>
                    <th className="py-2 font-semibold">Categoria</th>
                    <th className="py-2 text-right font-semibold">Avisos</th>
                    <th className="py-2 text-right font-semibold">No celular</th>
                    <th className="py-2 text-right font-semibold">Lidos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {notifStats.map((n) => (
                    <tr key={n.category}>
                      <td className="py-2 text-fg">{NOTIFICATION_CATEGORIES[n.category as NotificationCategory]?.label ?? n.category}</td>
                      <td className="py-2 text-right tabular-nums">{n.total}</td>
                      <td className="py-2 text-right tabular-nums">{n.total ? `${Math.round((n.pushed / n.total) * 100)}%` : "—"}</td>
                      <td className="py-2 text-right tabular-nums">{n.total ? `${Math.round((n.read / n.total) * 100)}%` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-dim">Só números por categoria: o texto dos avisos não aparece aqui.</p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader label="Erros" title="Histórico de erros do servidor" />
        <CardBody>
          {errors.length === 0 ? (
            <p className="text-sm text-muted">Nenhum erro registrado.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {errors.map((e) => (
                <li key={e.id} className="py-2">
                  <p className="flex flex-wrap gap-2 text-xs text-dim">
                    <span>{fmt.format(e.createdAt)}</span>
                    <span className="font-mono">{e.source}</span>
                    {e.path && <span className="font-mono">{e.path}</span>}
                    {e.digest && <span className="font-mono">#{e.digest}</span>}
                  </p>
                  <p className="mt-0.5 break-words text-fg">{e.message}</p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
