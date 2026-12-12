import type { Metadata } from "next";
import { BarSeries } from "@/components/charts/bar-series";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { apiUsageSummary, costEstimate, dbStats, NEON_FREE_STORAGE_BYTES, recentCronRuns, recentErrors, servicesStatus, usageByDay } from "@/lib/admin/system";
import { formatDayMonth } from "@/lib/dates";
import { allFlags } from "@/lib/flags";
import { toggleFlag } from "../../actions";

export const metadata: Metadata = { title: "Sistema" };
export const dynamic = "force-dynamic";

const STATE: Record<string, { tone: "ok" | "warn" | "danger" | "neutral"; label: string }> = {
  ok: { tone: "ok", label: "Funcionando" },
  aviso: { tone: "warn", label: "Atenção" },
  erro: { tone: "danger", label: "Com erro" },
  desligado: { tone: "neutral", label: "Não configurado" },
};

const SERVICE_LABEL: Record<string, string> = { ia: "IA", email: "E-mail", push: "Notificações", google: "Google", openfoodfacts: "Open Food Facts" };
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

export default async function AdminSystemPage() {
  const [services, stats, usage, aiDaily, cron, errors, flags, costs] = await Promise.all([
    servicesStatus(),
    dbStats(),
    apiUsageSummary(),
    usageByDay("ia", "requisicoes", 30),
    recentCronRuns(15),
    recentErrors(25),
    allFlags(),
    costEstimate(),
  ]);
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Sistema" subtitle="Status dos serviços, banco de dados, consumo de APIs, custos, tarefas agendadas, erros e funcionalidades." />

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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader label="Banco de dados" title={`${mb(stats.sizeBytes)} de 512 MB do plano gratuito`} />
          <CardBody>
            <div className="mb-4 h-2 rounded-full bg-surface-3" role="img" aria-label={`Armazenamento: ${Math.round((stats.sizeBytes / NEON_FREE_STORAGE_BYTES) * 100)}% do limite`}>
              <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(2, (stats.sizeBytes / NEON_FREE_STORAGE_BYTES) * 100))}%` }} />
            </div>
            <p className="mb-3 text-xs text-muted">
              Latência: {stats.latencyMs} ms · Conexões abertas: {stats.connections}
            </p>
            <table className="w-full text-sm">
              <caption className="sr-only">Maiores tabelas</caption>
              <thead className="text-left text-[11px] uppercase tracking-wider text-dim">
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
                <thead className="text-left text-[11px] uppercase tracking-wider text-dim">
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
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Requisições de IA por dia</p>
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
            <thead className="border-b border-line text-left text-[11px] uppercase tracking-wider text-dim">
              <tr>
                <th className="px-5 py-3 font-semibold">Serviço</th>
                <th className="px-5 py-3 font-semibold">Plano</th>
                <th className="px-5 py-3 font-semibold">Uso</th>
                <th className="px-5 py-3 font-semibold">Limite gratuito</th>
                <th className="px-5 py-3 text-right font-semibold">Custo/mês</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {costs.map((c) => (
                <tr key={c.service}>
                  <td className="px-5 py-2.5 text-fg">
                    {c.service}
                    {c.note && <p className="text-xs text-dim">{c.note}</p>}
                  </td>
                  <td className="px-5 py-2.5 text-muted">{c.plan}</td>
                  <td className="px-5 py-2.5 text-muted">
                    {c.usage}
                    {c.share !== null && <span className={c.share > 0.8 ? "ml-1 text-warn" : "ml-1 text-dim"}>({Math.round(c.share * 100)}%)</span>}
                  </td>
                  <td className="px-5 py-2.5 text-muted">{c.limit}</td>
                  <td className="px-5 py-2.5 text-right font-semibold text-fg">{c.monthly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-5 pb-4 pt-2 text-xs text-dim">Limites de referência de dezembro de 2026. Confirme nos painéis de cada provedor antes de crescer.</p>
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
                      {f.label} {f.enabled ? <Badge tone="ok">Ligado</Badge> : <Badge tone="danger">Desligado</Badge>}
                    </p>
                    <p className="text-xs text-muted">{f.description}</p>
                  </div>
                  <ActionButton action={toggleFlag.bind(null, f.key, !f.enabled)} variant="secondary" size="sm">
                    {f.enabled ? "Desligar" : "Ligar"}
                  </ActionButton>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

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
