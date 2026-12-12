import { Check, Minus } from "lucide-react";
import type { Metadata } from "next";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { planCounts } from "@/lib/admin/metrics";
import { ENTITLEMENT_LABEL, PLANS, PREMIUM_ENFORCED, type Entitlement, type PlanKey } from "@/lib/plans";

export const metadata: Metadata = { title: "Planos" };
export const dynamic = "force-dynamic";

export default async function AdminPlansPage() {
  const counts = await planCounts();
  const keys = Object.keys(PLANS) as PlanKey[];
  const entitlements = Object.keys(ENTITLEMENT_LABEL) as Entitlement[];
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Planos" subtitle="Arquitetura pronta para Free e Premium. A cobrança ainda não está ativa e nenhuma funcionalidade é bloqueada." />
      <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
        Bloqueio por plano: <strong className="text-fg">{PREMIUM_ENFORCED ? "ativo" : "desligado"}</strong>. Hoje todas as pessoas têm acesso a tudo. O plano de cada conta pode ser alterado em Usuários.
      </p>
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
          <table className="w-full min-w-[420px] text-sm">
            <caption className="sr-only">Recursos por plano</caption>
            <thead className="border-b border-line text-left text-[11px] uppercase tracking-wider text-dim">
              <tr>
                <th className="px-5 py-3 font-semibold">Recurso</th>
                {keys.map((k) => (
                  <th key={k} className="px-5 py-3 text-center font-semibold">
                    {PLANS[k].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {entitlements.map((e) => (
                <tr key={e}>
                  <td className="px-5 py-2.5 text-fg">{ENTITLEMENT_LABEL[e]}</td>
                  {keys.map((k) => (
                    <td key={k} className="px-5 py-2.5 text-center">
                      {PLANS[k].entitlements.includes(e) ? <Check className="mx-auto size-4 text-ok" aria-label="Incluído" /> : <Minus className="mx-auto size-4 text-dim" aria-label="Não incluído" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
