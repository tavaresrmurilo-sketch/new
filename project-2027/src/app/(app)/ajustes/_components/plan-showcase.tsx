import { Check, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/shell/logo";
import { Badge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { ENTITLEMENT_LABEL, ENTITLEMENT_TEXT, PREMIUM_PRICE_LABEL, type Entitlement, type PlanKey } from "@/lib/plans";

const TONE = {
  free: { icon: <LogoMark small />, tile: "blue", check: "text-ok" },
  premium: { icon: <Sparkles />, tile: "gold", check: "text-gold" },
} as const;

function PlanCard({ plan, name, badge, price, period, note, children }: { plan: PlanKey; name: string; badge: ReactNode; price: string; period?: string; note: string; children: ReactNode }) {
  const title = `cartao-${plan}`;
  return (
    <article aria-labelledby={title} className="min-w-0 rounded-card border border-card-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <IconTile tone={TONE[plan].tile}>{TONE[plan].icon}</IconTile>
        <h3 id={title} className="title min-w-0 flex-1 text-[20px] leading-tight">
          {name}
        </h3>
        {badge}
      </div>
      <p className="num mt-3 whitespace-nowrap text-[28px] font-bold leading-tight text-fg">
        {price}
        {period && <span className="text-base font-normal text-muted">/{period}</span>}
      </p>
      <p className="text-xs text-muted">{note}</p>
      <ul className="mt-4 space-y-2.5 border-t border-line pt-4">{children}</ul>
    </article>
  );
}

function Benefit({ plan, title, text }: { plan: PlanKey; title: string; text: string }) {
  return (
    <li className="flex gap-2.5">
      <Check className={cn("mt-0.5 size-4 shrink-0", TONE[plan].check)} strokeWidth={2.6} aria-hidden />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-fg">{title}</span>
        <span className="block text-xs text-muted">{text}</span>
      </span>
    </li>
  );
}

/**
 * Vitrine dos planos: os cartões Free e Premium lado a lado (um embaixo do outro no celular). Só apresenta:
 * não tem botão, link nem formulário, e nada aqui muda a conta de quem lê.
 */
export function PlanShowcase({ benefits, minor }: { benefits: Record<PlanKey, Entitlement[]>; minor: boolean }) {
  const [price, period] = PREMIUM_PRICE_LABEL.split("/") as [string, string];
  const items = (plan: PlanKey) => benefits[plan].map((e) => <Benefit key={e} plan={plan} title={ENTITLEMENT_LABEL[e]} text={ENTITLEMENT_TEXT[e]} />);
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <PlanCard plan="free" name="Free" badge={<Badge tone="ok">Disponível</Badge>} price="Grátis" note="Sem cobrança e sem anúncios">
          {items("free")}
          <Benefit plan="free" title="E tudo o que já existe hoje" text="Agenda, sono, assistente, pontos e conquistas" />
        </PlanCard>
        <PlanCard plan="premium" name="Premium" badge={<Badge tone="gold">Em breve</Badge>} price={price} period={period} note="Preço previsto">
          <Benefit plan="premium" title="Tudo do Free" text="O que é gratuito hoje continua gratuito" />
          {items("premium")}
        </PlanCard>
      </div>
      <div className="mt-3 space-y-1.5 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">
        <p>Por enquanto é só uma apresentação: não há assinatura, pagamento, teste gratuito nem cupom. O preço e os benefícios do Premium podem mudar até o lançamento.</p>
        {minor && <p>Para menores de 18 anos, contratar o Premium vai depender da autorização do responsável.</p>}
      </div>
    </div>
  );
}
