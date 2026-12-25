import { ArrowLeft, CalendarDays, Clock, History, Link2, ShieldCheck, TriangleAlert, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { IdentityFields } from "@/app/(app)/ajustes/_components/security-forms";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Toggle } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { needsEmailCode } from "@/lib/auth/identity";
import { getSession, requireUser } from "@/lib/auth/session";
import { FIXED_PROTECTIONS, formatMinutes, MAX_GUARDIANS } from "@/lib/family/rules";
import { FAMILY_EVENT_LABEL, familyEventDetail, teenOverview } from "@/lib/family/service";
import {
  cancelDeletionAction,
  disconnectGoogleAction,
  endLinkAction,
  inviteCoGuardianAction,
  requestDeletionAction,
  revokeAllShareLinksAction,
  revokeShareLinkAction,
  saveTeenControlsAction,
} from "../actions";
import { PrivacyNote } from "../_components/privacy-note";

export const metadata: Metadata = { title: "Acompanhamento" };

const TZ = "America/Sao_Paulo";
const dateOnly = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: TZ });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TZ });
const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: TZ });

function Section({ id, icon, title, description, children }: { id: string; icon: ReactNode; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <Card className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-fg">
          <span className="text-accent-bright [&_svg]:size-4" aria-hidden>
            {icon}
          </span>
          {title}
        </h2>
        {description && <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>}
        <div className="mt-5">{children}</div>
      </Card>
    </section>
  );
}

export default async function TeenPanelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const [view, session] = await Promise.all([teenOverview(user.id, id), getSession()]);
  if (!view) notFound();
  const { teen, controls, linkId } = view;
  const needsCode = session ? needsEmailCode(session) : false;
  const maxUsage = Math.max(...view.usage.map((u) => u.minutes), controls.dailyLimitMin ?? 0, 1);
  const weekTotal = view.usage.reduce((sum, u) => sum + u.minutes, 0);

  return (
    <div className="space-y-4">
      <Link href="/familia" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> Família
      </Link>
      <PageHeader
        eyebrow="Painel da família"
        title={teen.firstName}
        subtitle={`${teen.age !== null ? `${teen.age} anos · ` : ""}você acompanha desde ${dateOnly.format(view.since)}. ${teen.firstName} vê tudo o que for mudado aqui.`}
        className="mb-2"
      />

      {teen.deletionScheduledFor && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-danger-line bg-danger-soft px-4 py-3" role="status">
          <TriangleAlert className="size-4 shrink-0 text-danger" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-fg">
            A conta e todos os dados serão excluídos em <strong>{dateTime.format(teen.deletionScheduledFor)}</strong>. Até lá, {teen.firstName} pode baixar uma cópia dos dados.
          </p>
          <ActionButton action={cancelDeletionAction.bind(null, linkId)} variant="secondary" size="sm">
            Cancelar exclusão
          </ActionButton>
        </div>
      )}

      <Section id="protecoes" icon={<ShieldCheck />} title="Proteções sempre ligadas" description="Valem para todas as contas de menores de 18 anos e não podem ser desligadas.">
        <ul className="space-y-2.5">
          {FIXED_PROTECTIONS.map((p) => (
            <li key={p.title} className="flex gap-3 text-sm leading-relaxed">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
              <span>
                <strong className="font-semibold text-fg">{p.title}.</strong> <span className="text-muted">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="permissoes" icon={<ShieldCheck />} title="Permissões" description="Começam desligadas. Ligue só o que fizer sentido para a sua família; desligar vale na hora.">
        <ActionForm action={saveTeenControlsAction.bind(null, linkId)} keepOpen>
          <div className="divide-y divide-line">
            <Toggle
              name="allowProfessionals"
              defaultChecked={controls.allowProfessionals}
              label="Compartilhar com profissionais"
              description="Permite criar links para um instrutor ou professor ver as fichas e o histórico de treinos. Desligar revoga os links ativos."
            />
            <Toggle
              name="allowGoogleCalendar"
              defaultChecked={controls.allowGoogleCalendar}
              label="Integração com o Google Agenda"
              description="Permite conectar uma conta Google para ver e enviar compromissos. Desligar desconecta na hora."
            />
            <Toggle
              name="allowPurchases"
              defaultChecked={controls.allowPurchases}
              label="Planos, testes e cupons"
              description="Permite ativar o teste do Premium ou resgatar cupons. Hoje o app não cobra nada; se um dia cobrar, a compra continuará precisando desta autorização."
            />
          </div>
          <Field
            label="Aviso de tempo de uso por dia (minutos)"
            htmlFor="dailyLimitMin"
            hint="Opcional, de 15 a 600. Quando passar, o app mostra um aviso gentil; o uso não é bloqueado."
            className="mt-4"
          >
            <Input id="dailyLimitMin" name="dailyLimitMin" type="number" inputMode="numeric" min={15} max={600} step={5} placeholder="Sem aviso" defaultValue={controls.dailyLimitMin ?? ""} className="max-w-[200px]" />
          </Field>
          <SubmitButton className="mt-5">Salvar permissões</SubmitButton>
        </ActionForm>
      </Section>

      <Section
        id="profissionais"
        icon={<Link2 />}
        title="Profissionais com acesso"
        description="Links que o adolescente criou para instrutores ou professores. Eles veem só as fichas e o histórico de treinos."
      >
        {view.shareLinks.length === 0 ? (
          <p className="text-sm text-muted">Nenhum link de profissional ativo.</p>
        ) : (
          <>
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {view.shareLinks.map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-4 py-3">
                  <Link2 className="size-4 shrink-0 text-accent-bright" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{l.label}</p>
                    <p className="text-xs text-dim">
                      Criado em {dateOnly.format(l.createdAt)} · válido até {dateOnly.format(l.expiresAt)} · {l.lastUsedAt ? `último acesso ${dateTime.format(l.lastUsedAt)}` : "ainda não acessado"}
                    </p>
                  </div>
                  <ConfirmButton action={revokeShareLinkAction.bind(null, linkId, l.id)} confirmLabel="Revogar?">
                    Revogar
                  </ConfirmButton>
                </li>
              ))}
            </ul>
            {view.shareLinks.length > 1 && (
              <ConfirmButton action={revokeAllShareLinksAction.bind(null, linkId)} variant="outline" className="mt-3" confirmLabel="Revogar todos?">
                Revogar todos
              </ConfirmButton>
            )}
          </>
        )}
      </Section>

      <Section id="integracoes" icon={<CalendarDays />} title="Integrações">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-fg">Google Agenda</p>
            <p className="text-xs text-dim">
              {view.googleConnected ? "Conectado: o app lê e envia compromissos da agenda dessa conta Google." : controls.allowGoogleCalendar ? "Não conectado (permitido)." : "Não conectado. Para permitir, ligue a permissão acima."}
            </p>
          </div>
          {view.googleConnected ? (
            <ConfirmButton action={disconnectGoogleAction.bind(null, linkId)} variant="outline" confirmLabel="Desconectar?">
              Desconectar
            </ConfirmButton>
          ) : (
            <Badge>Desconectado</Badge>
          )}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-dim">O assistente usa sempre o modo básico do próprio app para menores de 18 anos: as conversas não vão para serviços externos de inteligência artificial.</p>
      </Section>

      <Section
        id="uso"
        icon={<Clock />}
        title="Tempo de uso"
        description={`Minutos com o app aberto em cada dia (total dos últimos 7 dias: ${formatMinutes(weekTotal)}). Não mostra o que foi feito em cada minuto.`}
      >
        <table className="w-full text-sm">
          <caption className="sr-only">Minutos de uso por dia nos últimos 7 dias</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Dia</th>
              <th scope="col">Tempo</th>
            </tr>
          </thead>
          <tbody>
            {view.usage.map((u) => {
              const over = controls.dailyLimitMin !== null && u.minutes > controls.dailyLimitMin;
              return (
                <tr key={u.date}>
                  <th scope="row" className="w-24 py-1.5 pr-3 text-left text-xs font-medium capitalize text-muted">
                    {weekday.format(new Date(`${u.date}T12:00:00-03:00`))}
                  </th>
                  <td className="py-1.5">
                    <div className="flex items-center gap-3">
                      <div className="h-2 flex-1 rounded-full bg-surface-3" aria-hidden>
                        <div className={`h-2 rounded-full ${over ? "bg-warn" : "bg-accent"}`} style={{ width: `${Math.max(u.minutes > 0 ? 2 : 0, Math.round((u.minutes / maxUsage) * 100))}%` }} />
                      </div>
                      <span className="w-28 text-right text-xs tabular-nums text-fg">
                        {formatMinutes(u.minutes)}
                        {over && <span className="ml-1 text-warn">· acima do aviso</span>}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-dim">{controls.dailyLimitMin ? `Aviso configurado: ${formatMinutes(controls.dailyLimitMin)} por dia.` : "Sem aviso de tempo configurado."}</p>
      </Section>

      <Section id="responsaveis" icon={<Users />} title="Responsáveis vinculados">
        <ul className="space-y-2">
          {view.guardians.map((g) => (
            <li key={g.linkId} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium text-fg">{g.name}</span>
              <span className="text-xs text-dim">{g.email}</span>
              {g.you && <Badge tone="accent">Você</Badge>}
              <span className="ml-auto text-xs text-dim">desde {dateOnly.format(g.since)}</span>
            </li>
          ))}
        </ul>
        {view.guardians.length < MAX_GUARDIANS && (
          <ActionForm action={inviteCoGuardianAction.bind(null, linkId)} keepOpen resetOnSuccess className="mt-5 border-t border-line pt-5">
            <Field
              label="Convidar outro responsável"
              htmlFor="co-guardian-email"
              hint={`Por exemplo, o outro pai ou a outra mãe. A pessoa cria o próprio acesso pelo link enviado a este e-mail, e ${teen.firstName} é avisado.`}
            >
              <Input id="co-guardian-email" name="email" type="email" inputMode="email" autoComplete="off" required placeholder="email@exemplo.com" />
            </Field>
            <SubmitButton variant="secondary" size="sm" className="mt-3">
              Enviar convite
            </SubmitButton>
          </ActionForm>
        )}
      </Section>

      <Section id="historico" icon={<History />} title="Histórico" description="O que foi feito na supervisão desta conta. O adolescente vê o mesmo histórico.">
        {view.events.length === 0 ? (
          <p className="text-sm text-muted">Nada por enquanto.</p>
        ) : (
          <ul className="divide-y divide-line">
            {view.events.map((e) => {
              const detail = familyEventDetail(e.action, e.details);
              return (
                <li key={e.id} className="py-2.5 text-sm">
                  <p className="text-fg">
                    {FAMILY_EVENT_LABEL[e.action] ?? e.action}
                    {detail && <span className="text-muted"> · {detail}</span>}
                  </p>
                  <p className="text-xs text-dim">
                    {e.actor} · {dateTime.format(e.createdAt)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section
        id="exclusao"
        icon={<TriangleAlert />}
        title="Excluir a conta e os dados"
        description={`Apaga a conta de ${teen.firstName} e todos os dados dela (treinos, refeições, diário, conversas, lembretes). A exclusão acontece 7 dias depois do pedido: ${teen.firstName} é avisado e pode baixar uma cópia dos dados nesse prazo, e você pode cancelar.`}
      >
        {teen.deletionScheduledFor ? (
          <p className="text-sm text-muted">Exclusão já agendada para {dateTime.format(teen.deletionScheduledFor)}. Use “Cancelar exclusão” no topo da página para desistir.</p>
        ) : (
          <ActionForm action={requestDeletionAction.bind(null, linkId)} keepOpen resetOnSuccess className="max-w-md space-y-4">
            <Field label="Para confirmar, digite EXCLUIR" htmlFor="confirm-delete">
              <Input id="confirm-delete" name="confirm" autoComplete="off" autoCapitalize="characters" placeholder="EXCLUIR" className="max-w-[240px]" required />
            </Field>
            <IdentityFields idPrefix="teen-del" passwordSet={user.passwordSet} needsCode={needsCode} />
            <SubmitButton variant="danger">Agendar exclusão</SubmitButton>
          </ActionForm>
        )}
      </Section>

      <Section id="encerrar" icon={<Users />} title="Deixar de acompanhar" description="Encerra o seu vínculo com esta conta. As permissões ficam como estão e o adolescente é avisado.">
        <ConfirmButton action={endLinkAction.bind(null, linkId)} variant="outline" confirmLabel="Toque de novo para encerrar">
          Encerrar acompanhamento
        </ConfirmButton>
      </Section>

      <PrivacyNote />
    </div>
  );
}
