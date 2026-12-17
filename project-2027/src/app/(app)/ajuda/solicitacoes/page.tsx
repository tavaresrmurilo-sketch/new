import { ArrowLeft, ChevronRight, MessageSquarePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { listTickets } from "@/lib/support";
import { SUPPORT_KINDS, SUPPORT_STATUS } from "@/lib/support-options";

export const metadata: Metadata = { title: "Minhas solicitações" };

export default async function TicketsPage() {
  const { user, tz } = await getContext();
  const tickets = await listTickets(user.id);
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: tz });
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/ajuda" className="-ml-2 mb-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Central de ajuda
      </Link>
      <PageHeader
        eyebrow="Suporte"
        title="Minhas solicitações"
        subtitle="Acompanhe as respostas da equipe."
        actions={
          <LinkButton href="/ajuda/contato" size="sm">
            <MessageSquarePlus className="size-4" /> Nova
          </LinkButton>
        }
      />
      <Card>
        <CardBody className="pt-3">
          {tickets.length === 0 ? (
            <EmptyState title="Nenhuma solicitação ainda" description="Quando você falar com a equipe, a conversa aparece aqui." />
          ) : (
            <ul className="divide-y divide-line">
              {tickets.map((t) => {
                const status = SUPPORT_STATUS[t.status] ?? SUPPORT_STATUS.aberto;
                return (
                  <li key={t.id}>
                    <Link href={`/ajuda/solicitacoes/${t.id}`} className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-3 transition-colors hover:bg-surface-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-fg">{t.subject}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <Badge tone={status.tone}>{status.label}</Badge>
                          {SUPPORT_KINDS[t.kind]?.label ?? t.kind} · {t.messages} {t.messages === 1 ? "mensagem" : "mensagens"} · {fmt.format(t.updatedAt)}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-dim" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
