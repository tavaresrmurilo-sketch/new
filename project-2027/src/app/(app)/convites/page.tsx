import { Gift, Lock, ShieldCheck, Trophy, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import { StatTile } from "@/components/charts/stat-tile";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { appUrl } from "@/lib/env";
import { REFERRAL_RULES } from "@/lib/referral-rules";
import { evaluateReferrals, getOrCreateReferralCode, referralStats } from "@/lib/referrals";
import { InviteShare } from "./invite-share";

export const metadata: Metadata = { title: "Convidar amigos" };

export default async function InvitesPage() {
  const { user, age } = await getContext();
  // Menores de 18 anos não participam do programa de convites (nem geram código).
  if (isMinorOrUnknown(age)) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <PageHeader eyebrow="Convites" title="Convidar amigos" />
        <Card>
          <EmptyState
            icon={<ShieldCheck />}
            title="Indisponível para menores de 18 anos"
            description="O programa de convites e as recompensas por indicação ficam desligados para contas de menores. Se quiser mostrar o app a alguém, basta indicar o endereço do site."
          />
        </Card>
      </div>
    );
  }
  // Atualiza os convites pendentes desta pessoa antes de mostrar (a tarefa diária faz o mesmo para todos).
  await evaluateReferrals(new Date(), user.id);
  const [code, stats] = await Promise.all([getOrCreateReferralCode(user.id), referralStats(user.id)]);
  const link = `${appUrl() ?? ""}/convite/${code}`;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader eyebrow="Convites" title="Convidar amigos" subtitle="Saúde fica mais fácil em boa companhia. Convide quem você quiser: o app é grátis para todo mundo." />

      <Card className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-accent/12 blur-3xl" aria-hidden />
        <CardBody className="relative space-y-5 pt-5">
          <div>
            <p className="label-caps">Seu link de convite</p>
            <p className="mt-2 break-all rounded-2xl border border-line bg-surface-2 px-4 py-3 font-mono text-sm text-fg" data-testid="link-convite">
              {link}
            </p>
            <p className="mt-3 text-sm text-muted">
              Seu código: <strong className="num text-lg tracking-[0.12em] text-fg" data-testid="codigo-convite">{code}</strong>
            </p>
          </div>
          <InviteShare link={link} code={code} />
        </CardBody>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Cadastros pelo convite" value={stats.total.toLocaleString("pt-BR")} icon={<Gift className="size-3.5" />} />
        <StatTile label="Valeram" value={stats.valid.toLocaleString("pt-BR")} icon={<UserCheck className="size-3.5" />} />
        <StatTile label="Aguardando uso" value={stats.pending.toLocaleString("pt-BR")} />
      </div>

      <Card>
        <CardHeader label="Conquistas" title="Convites que valeram" icon={<Trophy className="size-3.5" />} />
        <CardBody>
          <ul className="space-y-4">
            {stats.milestones.map((m) => (
              <li key={m.key}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className={cn("text-[15px] font-semibold", m.unlocked ? "text-accent-bright" : "text-fg")}>
                    {m.title}
                    {m.unlocked && <span className="sr-only"> (conquistada)</span>}
                  </span>
                  <span className="tabular-nums text-sm text-muted">
                    {m.current}/{m.target}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-muted">{m.description}</p>
                <div className="mt-2 h-2 rounded-full bg-surface-3" role="progressbar" aria-label={m.title} aria-valuemin={0} aria-valuemax={m.target} aria-valuenow={m.current}>
                  <div className={cn("h-2 rounded-full", m.unlocked ? "bg-accent-bright" : "bg-accent")} style={{ width: `${Math.max(m.current > 0 ? 6 : 0, (m.current / m.target) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardHeader label="Regras" title="Quando um convite vale" icon={<ShieldCheck className="size-3.5" />} />
        <CardBody className="space-y-3 text-sm leading-relaxed text-muted">
          <p>
            O convite vale quando a pessoa cria a conta pelo seu link ou código, conclui a configuração inicial e usa o app em {REFERRAL_RULES.activeDays} dias diferentes
            nas primeiras {REFERRAL_RULES.windowDays / 7} semanas. Até lá, ele aparece como &ldquo;aguardando uso&rdquo;.
          </p>
          <p>
            Para que a contagem seja justa, não valem: contas com variações do seu próprio e-mail, muitos cadastros da mesma rede com o mesmo convite e mais de{" "}
            {REFERRAL_RULES.perReferrerPerDay} cadastros no mesmo dia. Contas excluídas deixam de contar.
          </p>
          <p className="flex items-start gap-2">
            <Lock className="mt-0.5 size-4 shrink-0 text-accent-bright" aria-hidden />
            <span>Você vê só as contagens: o nome, o e-mail e os dados de quem entrou pelo seu convite continuam privados.</span>
          </p>
          {stats.invalid > 0 && (
            <p className="text-xs text-dim">
              {stats.invalid} {stats.invalid === 1 ? "cadastro não contou" : "cadastros não contaram"} por essas regras.
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
