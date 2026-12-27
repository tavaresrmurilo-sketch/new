import { Check, Eye, EyeOff, Lock, Minus } from "lucide-react";
import type { Metadata } from "next";
import { StatTile } from "@/components/charts/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { PlanShowcase } from "@/app/(app)/ajustes/_components/plan-showcase";
import { planCounts } from "@/lib/admin/metrics";
import { isEnabled } from "@/lib/flags";
import { isLockedFree, listCoupons, monetizationMetrics, planMatrix, premiumRedemptionsEnabled } from "@/lib/monetization";
import { ENTITLEMENT_LABEL, PLANS, PREMIUM_ENFORCED, showcaseBenefits, type Entitlement, type PlanKey } from "@/lib/plans";
import { adminSetEntitlement, adminToggleCoupon, toggleFlag } from "../../actions";
import { CouponForm } from "../../_components/forms";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Planos" };
export const dynamic = "force-dynamic";

const SOURCE_LABEL: Record<string, string> = { equipe: "Benefício da equipe", teste: "Teste gratuito", cupom: "Cupom" };

export default async function AdminPlansPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await requireAdmin();
  const [counts, matrix, coupons, metrics, visible, canRedeem] = await Promise.all([planCounts(), planMatrix(), listCoupons(), monetizationMetrics(), isEnabled("monetizacao"), premiumRedemptionsEnabled()]);
  const keys = Object.keys(PLANS) as PlanKey[];
  const entitlements = Object.keys(ENTITLEMENT_LABEL) as Entitlement[];
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
  const now = new Date();
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Planos e benefícios" subtitle="A vitrine do Free e do Premium, o que cada plano inclui e a estrutura pronta para o futuro. A cobrança não está ativa." />
      <Card>
        <CardHeader
          icon={visible ? <Eye /> : <EyeOff />}
          title="Vitrine de planos"
          label="Ajustes › Seu plano"
          action={<Badge tone={visible ? "ok" : "neutral"}>{visible ? "Visível" : "Escondida"}</Badge>}
        />
        <CardBody className="space-y-4">
          <p className="text-sm leading-relaxed text-muted">
            {visible ? "Dentro do app, as pessoas veem os cartões Free e Premium." : "Dentro do app, ninguém vê os cartões Free e Premium."} Quem abrir a tela vê a mudança em até 1 minuto. A página inicial pública, que já apresenta os planos,
            não depende desta opção.
          </p>
          <ActionButton action={toggleFlag.bind(null, "monetizacao", !visible)} variant={visible ? "secondary" : "primary"} size="sm">
            {visible ? "Esconder a vitrine" : "Mostrar a vitrine"}
          </ActionButton>
          <details className="border-t border-line pt-3">
            <summary className="inline-flex min-h-10 cursor-pointer list-none items-center text-sm font-bold text-go underline-offset-4 hover:underline marker:content-none">Ver como as pessoas veem</summary>
            <div className="mt-2">
              <PlanShowcase benefits={showcaseBenefits(matrix)} minor={false} />
            </div>
          </details>
        </CardBody>
      </Card>
      <ul className="space-y-1.5 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
        <li>
          Cobrança: <strong className="text-fg">desligada</strong> (nenhum meio de pagamento conectado).
        </li>
        <li>
          Bloqueio por plano: <strong className="text-fg">{PREMIUM_ENFORCED ? "ativo" : "desligado"}</strong>. Hoje todas as pessoas têm acesso a tudo, e as funções gratuitas de hoje nunca saem do Free.
        </li>
        <li>
          Assinatura, teste gratuito e resgate de cupons: <strong className="text-fg">{canRedeem ? "testes e cupons ativos" : "indisponíveis"}</strong>. {!canRedeem && "Nesta versão o servidor recusa todos, e nenhuma opção do painel os libera."}
        </li>
      </ul>

      <section aria-label="Conversão">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Premium agora" value={metrics.premiumActive} hint={Object.entries(metrics.bySource).map(([k, v]) => `${SOURCE_LABEL[k] ?? k}: ${v}`).join(" · ") || "Nenhuma conta"} />
          <StatTile label="Testes iniciados (30 dias)" value={metrics.trialsStarted30} />
          <StatTile label="Cupons resgatados (30 dias)" value={metrics.couponsRedeemed30} />
          <StatTile label="Benefícios vencidos (30 dias)" value={metrics.expired30} hint={`Teste → Premium depois do prazo: ${metrics.trialToPremium}`} />
        </div>
        <p className="mt-2 text-xs text-dim">Só contas reais (contas de teste ficam fora). Conversão em assinatura paga aparece quando houver cobrança.</p>
      </section>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {keys.map((k) => (
          <Card key={k}>
            <CardHeader label={`${counts[k] ?? 0} ${(counts[k] ?? 0) === 1 ? "conta" : "contas"}`} title={PLANS[k].label} />
            <CardBody>
              <p className="text-sm text-muted">{PLANS[k].description}</p>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <CardHeader label="Recursos" title="O que cada plano inclui" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Recursos por plano (cadeado: função gratuita de hoje, sempre no Free)</caption>
            <thead className="border-b border-line text-left text-xs text-dim">
              <tr>
                <th className="px-4 py-3 font-semibold">Recurso</th>
                {keys.map((k) => (
                  <th key={k} className="px-4 py-3 text-center font-semibold">
                    {PLANS[k].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {entitlements.map((e) => (
                <tr key={e}>
                  <td className="px-4 py-2.5 text-fg">{ENTITLEMENT_LABEL[e]}</td>
                  {keys.map((k) => {
                    const on = matrix[k].has(e);
                    const locked = isLockedFree(k, e);
                    return (
                      <td key={k} className="px-4 py-2 text-center">
                        {locked ? (
                          <span className="inline-flex items-center gap-1 text-ok" title="Função gratuita de hoje: continua no Free">
                            <Check className="size-4" aria-hidden />
                            <Lock className="size-3 text-dim" aria-label="Fixo no Free" />
                          </span>
                        ) : (
                          <ActionButton
                            action={adminSetEntitlement.bind(null, k, e, !on)}
                            variant="ghost"
                            size="icon-sm"
                            ariaLabel={`${ENTITLEMENT_LABEL[e]} no ${PLANS[k].label}: ${on ? "incluído (tocar para tirar)" : "fora (tocar para incluir)"}`}
                          >
                            {on ? <Check className="size-4 text-ok" /> : <Minus className="size-4 text-dim" />}
                          </ActionButton>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 pb-4 text-xs text-dim">A matriz define os benefícios que aparecem na vitrine. Ela só libera ou bloqueia recursos quando o bloqueio por plano for ligado (junto com a cobrança). Até lá, ninguém perde acesso.</p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <Card>
          <CardHeader label="Cupons" title="Novo cupom" />
          <CardBody>
            {!canRedeem && <p className="mb-4 text-sm leading-relaxed text-muted">Dá para deixar cupons prontos, mas ninguém consegue resgatar enquanto o Premium estiver só em apresentação.</p>}
            <CouponForm />
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Cupons" title="Cupons criados" />
          <CardBody>
            {coupons.length === 0 ? (
              <p className="text-sm text-muted">Nenhum cupom ainda.</p>
            ) : (
              <ul className="divide-y divide-line">
                {coupons.map((c) => {
                  const expired = c.expiresAt !== null && c.expiresAt <= now;
                  const full = c.maxRedemptions !== null && c.redemptions >= c.maxRedemptions;
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                          <code className="rounded bg-surface-3 px-1.5 py-0.5 text-xs">{c.code}</code>
                          {c.active && !expired && !full ? <Badge tone="ok">Ativo</Badge> : <Badge>{!c.active ? "Encerrado" : expired ? "Expirado" : "Esgotado"}</Badge>}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {c.description} · {c.premiumDays} dias de Premium · {c.redemptions}
                          {c.maxRedemptions !== null ? ` de ${c.maxRedemptions}` : ""} usos{c.expiresAt ? ` · até ${fmt.format(c.expiresAt)}` : ""}
                        </p>
                      </div>
                      <ActionButton action={adminToggleCoupon.bind(null, c.id, !c.active)} variant="secondary" size="sm">
                        {c.active ? "Encerrar" : "Reativar"}
                      </ActionButton>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
