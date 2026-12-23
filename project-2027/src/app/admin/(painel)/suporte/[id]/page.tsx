import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { adminGetTicket } from "@/lib/support";
import { SUPPORT_AREAS, SUPPORT_KINDS, SUPPORT_STATUS, type SupportArea, type SupportStatus } from "@/lib/support-options";
import { isUuid } from "@/lib/validation";
import { adminChangeTicketStatus } from "../../../actions";
import { AdminReplyForm } from "../../../_components/forms";
import { logAdminView } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Solicitação" };
export const dynamic = "force-dynamic";

export default async function AdminTicketPage({ params }: PageProps<"/admin/suporte/[id]">) {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const t = await adminGetTicket(id);
  if (!t) notFound();
  await logAdminView(admin, "viu_solicitacao", t.userId);
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-5">
      <Link href="/admin/suporte" className="-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Suporte
      </Link>
      <PageHeader eyebrow={SUPPORT_KINDS[t.kind]?.label ?? "Solicitação"} title={t.subject} />
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader label="Conversa" />
          <CardBody>
            <ol className="space-y-3">
              {t.messageList.map((m) => (
                <li key={m.id} className={cn("flex", m.author === "equipe" ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[88%] rounded-2xl px-4 py-3", m.author === "equipe" ? "bg-accent-soft" : "bg-surface-3")}>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-dim">
                      {m.author === "equipe" ? "Equipe" : t.userName} · {fmt.format(m.createdAt)}
                    </p>
                    <p className="whitespace-pre-line text-[15px] leading-relaxed text-fg">{m.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-5 border-t border-line pt-4">
              <AdminReplyForm id={t.id} />
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Detalhes" />
          <CardBody className="space-y-3 text-sm">
            <p>
              <Badge tone={SUPPORT_STATUS[t.status]?.tone}>{SUPPORT_STATUS[t.status]?.label ?? t.status}</Badge>
            </p>
            <dl className="space-y-2">
              <div>
                <dt className="text-xs text-dim">Pessoa</dt>
                <dd className="text-fg">
                  <Link href={`/admin/usuarios/${t.userId}`} className="font-semibold text-accent-bright hover:underline">
                    {t.userName}
                  </Link>{" "}
                  · {t.userEmail} · plano {t.userPlan}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-dim">Área</dt>
                <dd className="text-fg">{t.area ? (SUPPORT_AREAS[t.area as SupportArea] ?? t.area) : "Não informada"}</dd>
              </div>
              <div>
                <dt className="text-xs text-dim">Aparelho e versão</dt>
                <dd className="text-fg">{[t.device ?? "Aparelho não informado", t.appVersion ? `versão ${t.appVersion}` : null].filter(Boolean).join(" · ")}</dd>
              </div>
              <div>
                <dt className="text-xs text-dim">Aberta em</dt>
                <dd className="text-fg">{fmt.format(t.createdAt)}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              {(Object.keys(SUPPORT_STATUS) as SupportStatus[])
                .filter((s) => s !== t.status)
                .map((s) => (
                  <ActionButton key={s} action={adminChangeTicketStatus.bind(null, t.id, s)} variant="secondary" size="sm">
                    Marcar: {SUPPORT_STATUS[s].label}
                  </ActionButton>
                ))}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
