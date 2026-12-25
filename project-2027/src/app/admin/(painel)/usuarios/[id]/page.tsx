import { and, count, desc, eq, notInArray } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { ADMIN_VIEWS, logAdminView } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";
import { liveSession } from "@/lib/auth/session";
import { activityDays } from "@/lib/admin/metrics";
import { db } from "@/lib/db";
import { adminAuditLog, guardianLinks, oauthAccounts, pushSubscriptions, sessions, subscriptionEvents, users } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { ageOn } from "@/lib/profile-options";
import { isUuid } from "@/lib/validation";
import { resendUserVerification, revokeUserSessions, setUserPlan, setUserSuspended } from "../../../actions";
import { DeleteUserForm, GrantPremiumForm } from "../../../_components/forms";
import { AdminRoleControl } from "../../../_components/mfa-forms";

const PLAN_EVENT_LABEL: Record<string, string> = {
  teste_iniciado: "Teste gratuito iniciado",
  cupom_resgatado: "Cupom resgatado",
  premium_concedido: "Premium concedido pela equipe",
  premium_removido: "Voltou para o Free (equipe)",
  premium_expirado: "Benefício venceu: voltou para o Free",
};

export const metadata: Metadata = { title: "Conta" };
export const dynamic = "force-dynamic";

export default async function AdminUserPage({ params }: PageProps<"/admin/usuarios/[id]">) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Só os campos da tela: senha e e-mail do responsável nem saem do banco.
  const [u] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      kind: users.kind,
      createdAt: users.createdAt,
      birthDate: users.birthDate,
      emailVerifiedAt: users.emailVerifiedAt,
      passwordSet: users.passwordSet,
      suspendedAt: users.suspendedAt,
      deletionScheduledFor: users.deletionScheduledFor,
      guardianConsentAt: users.guardianConsentAt,
      guardianConfirmedAt: users.guardianConfirmedAt,
      plan: users.plan,
      planSource: users.planSource,
      premiumUntil: users.premiumUntil,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!u) notFound();
  await logAdminView(admin, "viu_conta", u.id);
  const [[live], logins, [devices], days30, history] = await Promise.all([
    db.select({ n: count() }).from(sessions).where(and(eq(sessions.userId, u.id), liveSession())),
    db.select({ provider: oauthAccounts.provider, createdAt: oauthAccounts.createdAt }).from(oauthAccounts).where(eq(oauthAccounts.userId, u.id)),
    db.select({ n: count() }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, u.id)),
    activityDays(u.id, 30),
    db
      .select()
      .from(adminAuditLog)
      // As consultas à conta ficam em Auditoria; aqui, só o que foi feito nela.
      .where(and(eq(adminAuditLog.targetUserId, u.id), notInArray(adminAuditLog.action, [...ADMIN_VIEWS])))
      .orderBy(desc(adminAuditLog.createdAt))
      .limit(10),
  ]);
  const planHistory = await db.select().from(subscriptionEvents).where(eq(subscriptionEvents.userId, u.id)).orderBy(desc(subscriptionEvents.createdAt)).limit(20);
  // Painel da família: só contagens de vínculos ativos (quem acompanha e quem é acompanhado).
  const [[asTeen], [asGuardian]] = await Promise.all([
    db.select({ n: count() }).from(guardianLinks).where(and(eq(guardianLinks.teenId, u.id), eq(guardianLinks.status, "ativo"))),
    db.select({ n: count() }).from(guardianLinks).where(and(eq(guardianLinks.guardianId, u.id), eq(guardianLinks.status, "ativo"))),
  ]);
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  const age = ageOn(u.birthDate, new Date().toISOString().slice(0, 10));
  const self = u.id === admin.id;
  return (
    <div className="space-y-5">
      <p className="text-sm">
        <Link href="/admin/usuarios" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
          ← Usuários
        </Link>
      </p>
      <PageHeader eyebrow="Conta" title={u.name} subtitle={u.email} />
      <div className="flex flex-wrap gap-1.5">
        {u.role === "admin" && <Badge tone="accent">Admin</Badge>}
        {u.suspendedAt ? <Badge tone="danger">Suspensa desde {fmt.format(u.suspendedAt)}</Badge> : <Badge tone="ok">Ativa</Badge>}
        <Badge tone={u.plan === "premium" ? "gold" : "neutral"}>{u.plan === "premium" ? "Premium" : "Free"}</Badge>
        {u.emailVerifiedAt ? <Badge tone="ok">E-mail confirmado</Badge> : <Badge tone="warn">E-mail não confirmado</Badge>}
        {age !== null && age < 18 && <Badge tone="warn">Menor de 18 anos</Badge>}
        {u.kind === "responsavel" && <Badge tone="accent">Conta de responsável</Badge>}
        {u.deletionScheduledFor && <Badge tone="danger">Exclusão pedida pelo responsável: {fmt.format(u.deletionScheduledFor)}</Badge>}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader label="Cadastro" title="Informações da conta" />
          <CardBody>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-dim">Criada em</dt>
              <dd className="text-fg">{fmt.format(u.createdAt)}</dd>
              <dt className="text-dim">Faixa etária</dt>
              <dd className="text-fg">{age === null ? "Não informada" : age < 18 ? "13 a 17 anos" : age >= 65 ? "65 anos ou mais" : "18 a 64 anos"}</dd>
              <dt className="text-dim">Responsável</dt>
              <dd className="text-fg">{age !== null && age < 18 ? (u.guardianConfirmedAt ? "Autorização confirmada" : u.guardianConsentAt ? "Ciência declarada" : "Pendente") : "Não se aplica"}</dd>
              <dt className="text-dim">Painel da família</dt>
              <dd className="text-fg">
                {[(asTeen?.n ?? 0) > 0 ? `${asTeen!.n} ${asTeen!.n === 1 ? "responsável vinculado" : "responsáveis vinculados"}` : null, (asGuardian?.n ?? 0) > 0 ? `acompanha ${asGuardian!.n} ${asGuardian!.n === 1 ? "conta" : "contas"}` : null].filter(Boolean).join(" · ") || "Sem vínculos"}
              </dd>
              <dt className="text-dim">Entrar com</dt>
              <dd className="text-fg">{[u.passwordSet ? "Senha" : null, ...logins.map((l) => (l.provider === "google" ? "Google" : l.provider))].filter(Boolean).join(" · ")}</dd>
              <dt className="text-dim">Sessões ativas</dt>
              <dd className="text-fg">{live?.n ?? 0}</dd>
              <dt className="text-dim">Aparelhos com notificação</dt>
              <dd className="text-fg">{devices?.n ?? 0}</dd>
              <dt className="text-dim">Dias ativos (30 dias)</dt>
              <dd className="text-fg">{days30}</dd>
            </dl>
            <p className="mt-4 text-xs text-dim">Por privacidade, o painel não mostra treinos, refeições, sono, hidratação, anotações nem conversas.</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader label="Ações" title="Gerenciar conta" />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {!self &&
                (u.suspendedAt ? (
                  <ActionButton action={setUserSuspended.bind(null, u.id, false)} variant="secondary" size="sm">
                    Reativar conta
                  </ActionButton>
                ) : (
                  <ConfirmButton action={setUserSuspended.bind(null, u.id, true)} size="sm" confirmLabel="Suspender?">
                    Suspender conta
                  </ConfirmButton>
                ))}
              <ConfirmButton action={revokeUserSessions.bind(null, u.id)} size="sm" confirmLabel="Encerrar sessões?">
                Encerrar sessões
              </ConfirmButton>
              {emailAvailable() && !u.emailVerifiedAt && (
                <ActionButton action={resendUserVerification.bind(null, u.id)} variant="secondary" size="sm">
                  Reenviar confirmação
                </ActionButton>
              )}
            </div>
            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">
                  Plano: <strong className="text-fg">{u.plan === "premium" ? "Premium" : "Free"}</strong>
                  {u.plan === "premium" && (u.premiumUntil ? ` até ${fmt.format(u.premiumUntil)}` : " sem prazo")}
                  {u.planSource ? ` · ${u.planSource === "equipe" ? "benefício da equipe" : u.planSource === "teste" ? "teste gratuito" : "cupom"}` : ""}
                </span>
                <ActionButton action={setUserPlan.bind(null, u.id, u.plan === "premium" ? "free" : "premium")} variant="secondary" size="sm">
                  {u.plan === "premium" ? "Mudar para Free" : "Mudar para Premium"}
                </ActionButton>
                <span className="text-xs text-dim">(sem cobrança)</span>
              </div>
              <GrantPremiumForm id={u.id} />
              {planHistory.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted">Histórico do plano ({planHistory.length})</summary>
                  <ul className="mt-2 space-y-1 text-xs text-muted">
                    {planHistory.map((e) => (
                      <li key={e.id}>
                        {fmt.format(e.createdAt)} · {PLAN_EVENT_LABEL[e.event] ?? e.event}
                        {e.premiumUntil ? ` (até ${fmt.format(e.premiumUntil)})` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            {!self && (
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                <AdminRoleControl id={u.id} isAdmin={u.role === "admin"} />
              </div>
            )}
            {!self && u.role !== "admin" && (
              <details className="rounded-2xl border border-danger-line bg-danger-soft">
                <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-danger marker:content-none">Excluir conta</summary>
                <div className="border-t border-danger-line px-4 pb-4 pt-3">
                  <DeleteUserForm id={u.id} />
                </div>
              </details>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader label="Auditoria" title="Ações administrativas nesta conta" />
        <CardBody>
          {history.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma ação registrada.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="text-fg">{h.action.replaceAll("_", " ")}</span>
                  <span className="text-xs text-dim">
                    {h.adminEmail} · {fmt.format(h.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
