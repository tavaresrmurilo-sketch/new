import { desc } from "drizzle-orm";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { AUDIENCE_LABEL } from "@/lib/announcements";
import { db } from "@/lib/db";
import { announcements } from "@/lib/db/schema";
import { endAnnouncement } from "../../actions";
import { AnnouncementForm } from "../../_components/forms";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Comunicados" };
export const dynamic = "force-dynamic";

/** O envio a muita gente continua depois da resposta. Passados 6 minutos (a hospedagem encerra aos 5), ele parou no meio. */
function pushLine(sentAt: Date, devices: number | null, now: Date): string {
  if (devices !== null) return `notificação em ${devices} ${devices === 1 ? "aparelho" : "aparelhos"}`;
  return now.getTime() - sentAt.getTime() < 6 * 60_000 ? "notificação saindo agora" : "a notificação parou antes de chegar a todos";
}

export default async function AdminAnnouncementsPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await requireAdmin();
  const rows = await db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(30);
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Comunicados" subtitle="Mensagens no topo do app para todas as pessoas ou por plano. A notificação é opcional e limitada a uma por dia." />
      <Card>
        <CardHeader label="Novo" title="Publicar comunicado" />
        <CardBody>
          <AnnouncementForm />
        </CardBody>
      </Card>
      <Card>
        <CardHeader label="Histórico" title="Comunicados publicados" />
        <CardBody>
          {rows.length === 0 ? (
            <p className="text-sm text-muted">Nenhum comunicado ainda.</p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((a) => {
                const active = a.startsAt <= now && (!a.endsAt || a.endsAt > now);
                return (
                  <li key={a.id} className="flex flex-wrap items-start gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                        {a.title}
                        {active ? <Badge tone="ok">No ar</Badge> : <Badge>Encerrado</Badge>}
                        {a.level === "importante" && <Badge tone="accent">Importante</Badge>}
                      </p>
                      <p className="mt-0.5 whitespace-pre-line text-sm text-muted">{a.body}</p>
                      <p className="mt-1 text-xs text-dim">
                        {AUDIENCE_LABEL[a.audience] ?? a.audience} · desde {fmt.format(a.startsAt)}
                        {a.endsAt ? ` até ${fmt.format(a.endsAt)}` : ""}
                        {a.pushSentAt ? ` · ${pushLine(a.pushSentAt, a.pushRecipients, now)}` : ""}
                      </p>
                    </div>
                    {active && (
                      <ConfirmButton action={endAnnouncement.bind(null, a.id)} size="sm" confirmLabel="Encerrar?">
                        Encerrar
                      </ConfirmButton>
                    )}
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
