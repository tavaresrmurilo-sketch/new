import { Gift, UserCheck, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarSeries } from "@/components/charts/bar-series";
import { StatTile } from "@/components/charts/stat-tile";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatDayMonth } from "@/lib/dates";
import { REASON_LABELS, REFERRAL_RULES } from "@/lib/referral-rules";
import { referralOverview } from "@/lib/referrals";
import { logAdminView } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Indicações" };
export const dynamic = "force-dynamic";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export default async function AdminReferralsPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await logAdminView(await requireAdmin(), "viu_indicacoes");
  const r = await referralOverview(30);
  const decided = r.valid + r.invalid;
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Indicações" subtitle="Crescimento pelos convites dos últimos 30 dias. Só contagens: ninguém vê os dados de saúde de quem entrou." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Cadastros por convite" value={r.total.toLocaleString("pt-BR")} icon={<Gift className="size-3.5" />} hint={`${pct(r.signups ? r.fromReferral / r.signups : null)} dos cadastros`} />
        <StatTile label="Convites que valeram" value={r.valid.toLocaleString("pt-BR")} icon={<UserCheck className="size-3.5" />} hint={`${pct(decided ? r.valid / decided : null)} dos já decididos`} />
        <StatTile label="Aguardando uso" value={r.pending.toLocaleString("pt-BR")} icon={<UserPlus className="size-3.5" />} hint={`Até ${REFERRAL_RULES.windowDays} dias após o cadastro`} />
        <StatTile label="Não valeram" value={r.invalid.toLocaleString("pt-BR")} icon={<Users className="size-3.5" />} hint="Regras contra fraude ou sem uso" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader label="Últimos 30 dias" title="Cadastros por convite, por dia" />
          <CardBody>
            <BarSeries data={r.byDay.map((d) => ({ label: formatDayMonth(d.date), value: d.value, full: formatDayMonth(d.date) }))} tableCaption="Cadastros por convite por dia nos últimos 30 dias" />
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Antifraude" title="Por que alguns não valeram" />
          <CardBody>
            {r.reasons.length === 0 ? (
              <p className="text-sm text-muted">Nenhum convite barrado no período.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {r.reasons.map((x) => (
                  <li key={x.reason} className="flex items-start justify-between gap-4 border-b border-line pb-2 last:border-0">
                    <span className="text-muted">{REASON_LABELS[x.reason] ?? x.reason}</span>
                    <span className="tabular-nums font-semibold text-fg">{x.n}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-xs text-dim">
              Regras: vale com a configuração inicial concluída e uso em {REFERRAL_RULES.activeDays} dias diferentes nos primeiros {REFERRAL_RULES.windowDays} dias. Não
              valem variações do e-mail de quem convidou, mais de {REFERRAL_RULES.perNetworkPer30Days} cadastros da mesma rede em 30 dias nem mais de{" "}
              {REFERRAL_RULES.perReferrerPerDay} por dia no mesmo convite.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader label="Últimos 30 dias" title="Quem mais convidou" />
        <CardBody>
          {r.top.length === 0 ? (
            <p className="text-sm text-muted">Ainda sem convites no período.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <caption className="sr-only">Contas com mais convites nos últimos 30 dias</caption>
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-dim">
                    <th className="pb-2 font-semibold">Conta</th>
                    <th className="pb-2 text-right font-semibold">Valeram</th>
                    <th className="pb-2 text-right font-semibold">Cadastros</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.top.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2">
                        <Link href={`/admin/usuarios/${t.id}`} className="font-semibold text-fg hover:text-accent-bright">
                          {t.name}
                        </Link>
                        <p className="text-xs text-dim">{t.email}</p>
                      </td>
                      <td className="py-2 text-right tabular-nums text-fg">{t.valid}</td>
                      <td className="py-2 text-right tabular-nums text-muted">{t.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
