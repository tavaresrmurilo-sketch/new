import { ArrowLeft, CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getTicket } from "@/lib/support";
import { SUPPORT_AREAS, SUPPORT_KINDS, SUPPORT_STATUS, type SupportArea } from "@/lib/support-options";
import { isUuid } from "@/lib/validation";
import { resolveSupportTicket } from "../../actions";
import { ReplyForm } from "../../_components/forms";

export const metadata: Metadata = { title: "Solicitação" };

export default async function TicketPage({ params, searchParams }: PageProps<"/ajuda/solicitacoes/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const { user, tz } = await getContext();
  const ticket = await getTicket(user.id, id);
  if (!ticket) notFound();
  const status = SUPPORT_STATUS[ticket.status] ?? SUPPORT_STATUS.aberto;
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: tz });
  const resolved = ticket.status === "resolvido";

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/ajuda/solicitacoes" className="-ml-2 mb-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Minhas solicitações
      </Link>
      <PageHeader eyebrow={SUPPORT_KINDS[ticket.kind]?.label ?? "Solicitação"} title={ticket.subject} />
      {sp.nova === "1" && (
        <div className="mb-4 flex items-start gap-3 rounded-card border border-leaf-line bg-ok-soft p-4" role="status">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok" aria-hidden />
          <p className="text-sm text-fg">Solicitação enviada. A resposta da equipe aparece aqui e na central de notificações.</p>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span>
          Aberta em {fmt.format(ticket.createdAt)}
          {ticket.area ? ` · ${SUPPORT_AREAS[ticket.area as SupportArea] ?? ticket.area}` : ""}
        </span>
      </div>
      <Card>
        <CardBody className="pt-5">
          <ol className="space-y-3" aria-label="Conversa">
            {ticket.messageList.map((m) => (
              <li key={m.id} className={cn("flex", m.author === "equipe" ? "justify-start" : "justify-end")}>
                <div className={cn("max-w-[88%] rounded-2xl px-4 py-3", m.author === "equipe" ? "rounded-bl-md bg-surface-3" : "rounded-br-md bg-accent-soft")}>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-dim">
                    {m.author === "equipe" ? "Equipe PROJECT 2027" : "Você"} · {fmt.format(m.createdAt)}
                  </p>
                  <p className="whitespace-pre-line text-[15px] leading-relaxed text-fg">{m.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-5 border-t border-line pt-4">
            <ReplyForm ticketId={ticket.id} reopen={resolved} />
          </div>
          {!resolved && (
            <div className="mt-3 flex justify-end">
              <ActionButton action={resolveSupportTicket.bind(null, ticket.id)} variant="ghost" size="sm">
                <CheckCircle2 className="size-4" /> Marcar como resolvida
              </ActionButton>
            </div>
          )}
        </CardBody>
      </Card>
      {(ticket.device || ticket.appVersion) && (
        <p className="mt-3 px-1 text-xs text-dim">
          Informações enviadas: {[ticket.device, ticket.appVersion ? `versão ${ticket.appVersion}` : null].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
}
