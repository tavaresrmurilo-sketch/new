import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { Capacity, Quota } from "@/lib/admin/consumption";
import type { EconomyLevel } from "@/lib/economy";
import { LIMITS } from "@/lib/limits";

const LEVEL: Record<EconomyLevel, string> = {
  normal: "Economia desligada: o app deixa prontas as telas que cada pessoa costuma abrir em seguida.",
  atencao: "Economia em atenção: só a tela mais provável fica pronta antes do toque.",
  economia: "Economia ligada: nenhuma tela fica pronta antes do toque, e trocar de aba espera o servidor por um instante.",
};
const PERIOD: Record<Quota["period"], string> = { "30 dias": "nos últimos 30 dias", mês: "neste mês", dia: "hoje", total: "no total" };

const percent = (share: number) => `${Math.round(share * 100)}%`;
const amount = (n: number, unit: string) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: n < 10 ? 2 : 0 })}${unit ? ` ${unit}` : ""}`;

function state(q: Quota): { tone: "ok" | "warn" | "danger"; label: string } {
  if (q.share >= 1) return { tone: "danger", label: "Acabou" };
  if (q.endsAt) return { tone: "danger", label: `Acaba por volta de ${q.endsAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })}` };
  return Math.max(q.share, q.projected) >= 0.8 ? { tone: "warn", label: "Perto do limite" } : { tone: "ok", label: "Com folga" };
}

/** Quanto de cada cota gratuita já foi, para onde vai no ritmo atual e o que o app está fazendo para poupar. */
export function QuotaCard({ quotas, level, brake, capacity }: { quotas: Quota[]; level: EconomyLevel; brake: boolean; capacity: Capacity | null }) {
  const ending = quotas.filter((q) => q.endsAt).length;
  return (
    <Card>
      <div id="cotas" className="scroll-mt-28" />
      <CardHeader label="Cotas gratuitas" title={ending === 0 ? "Tudo cabe no ritmo atual" : ending === 1 ? "Uma cota vai acabar" : `${ending} cotas vão acabar`} />
      <CardBody>
        <ul className="grid grid-cols-1 gap-x-8 gap-y-4 lg:grid-cols-2">
          {quotas.map((q) => {
            const { tone, label } = state(q);
            return (
              <li key={q.key}>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-fg">
                  {q.label}
                  <span className="text-xs font-normal text-dim">{q.service}</span>
                  <span className="ml-auto">
                    <Badge tone={tone}>{label}</Badge>
                  </span>
                </p>
                <div className="bar-track mt-1.5" role="img" aria-label={`${q.label}: ${percent(q.share)} do limite`}>
                  <div className="bar-fill" style={{ width: percent(Math.min(1, Math.max(0.01, q.share))) }} />
                </div>
                <p className="mt-1 text-xs text-muted">
                  {amount(q.used, q.unit)} de {amount(q.limit, q.unit)} {PERIOD[q.period]} ({percent(q.share)})
                  {(q.period === "mês" || q.period === "30 dias") && <> · no ritmo atual, chega a {percent(q.projected)}</>}
                </p>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-fg">{LEVEL[level]}</p>
        {brake && <p className="mt-1 text-sm text-warn">Freio ligado: contas novas pausadas e até {LIMITS.actionsPerDayOnBrake} alterações por conta por dia, até voltar a sobrar.</p>}
        <p className="mt-1 text-sm text-muted">
          {capacity
            ? `Pelo gasto médio dos últimos 7 dias (${capacity.activePerDay} pessoas ativas por dia), cabem cerca de ${capacity.people.toLocaleString("pt-BR")} pessoas ativas por dia. O primeiro limite é: ${quotas.find((q) => q.key === capacity.limitedBy)?.label.toLowerCase()}. As horas do banco não entram nesta conta.`
            : "Quando houver pelo menos 10 pessoas ativas por dia durante uma semana, aparece aqui quantas ainda cabem."}
        </p>
        <p className="mt-3 text-xs text-dim">
          Vercel e Neon não informam o consumo ao app: ele conta o próprio, e os números ficam um pouco abaixo dos reais. As cotas da Vercel são da conta inteira e não incluem aqui os outros projetos dela.
          Na Neon, 1 CU-h são 4 horas do banco ligado.
        </p>
      </CardBody>
    </Card>
  );
}
