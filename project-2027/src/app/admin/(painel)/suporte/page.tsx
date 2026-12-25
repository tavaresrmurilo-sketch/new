import { Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { adminListTickets, ratingSummary, supportOverview } from "@/lib/support";
import { isSupportKind, isSupportStatus, SUPPORT_KINDS, SUPPORT_STATUS, type SupportKind, type SupportStatus } from "@/lib/support-options";
import { logAdminView } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Suporte" };
export const dynamic = "force-dynamic";

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn("inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-[13px] font-semibold", active ? "bg-accent text-white" : "bg-surface-3 text-muted hover:text-fg")}
    >
      {children}
    </Link>
  );
}

export default async function AdminSupportPage({ searchParams }: PageProps<"/admin/suporte">) {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await logAdminView(await requireAdmin(), "viu_solicitacoes");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const status: SupportStatus | null = isSupportStatus(one(sp.status)) ? (one(sp.status) as SupportStatus) : null;
  const kind: SupportKind | null = isSupportKind(one(sp.tipo)) ? (one(sp.tipo) as SupportKind) : null;
  const [tickets, overview, ratings] = await Promise.all([adminListTickets({ status, kind }), supportOverview(), ratingSummary()]);
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  const href = (s: SupportStatus | null, k: SupportKind | null) => {
    const q = new URLSearchParams();
    if (s) q.set("status", s);
    if (k) q.set("tipo", k);
    return q.size ? `/admin/suporte?${q}` : "/admin/suporte";
  };
  const maxDist = Math.max(1, ...ratings.distribution);

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Suporte" subtitle="Solicitações da central de ajuda e avaliações voluntárias do app. Quem aguarda a equipe aparece primeiro." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(SUPPORT_STATUS) as SupportStatus[]).map((s) => (
          <Card key={s}>
            <CardBody className="pt-4">
              <p className="label-caps">{SUPPORT_STATUS[s].label}</p>
              <p className="num mt-1 text-3xl font-bold text-fg">{overview.byStatus[s]}</p>
            </CardBody>
          </Card>
        ))}
        <Card>
          <CardBody className="pt-4">
            <p className="label-caps">1ª resposta (mediana, 30 dias)</p>
            <p className="num mt-1 text-3xl font-bold text-fg">{overview.medianFirstReplyHours === null ? "—" : `${overview.medianFirstReplyHours.toLocaleString("pt-BR")} h`}</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader label="Fila" title="Solicitações" />
        <CardBody>
          <nav aria-label="Filtros" className="mb-3 flex flex-wrap gap-2">
            <Chip href={href(null, kind)} active={!status}>
              Todas
            </Chip>
            {(Object.keys(SUPPORT_STATUS) as SupportStatus[]).map((s) => (
              <Chip key={s} href={href(s, kind)} active={status === s}>
                {SUPPORT_STATUS[s].label}
              </Chip>
            ))}
            <span className="mx-1 w-px self-stretch bg-line" aria-hidden />
            {(Object.keys(SUPPORT_KINDS) as SupportKind[]).map((k) => (
              <Chip key={k} href={href(status, kind === k ? null : k)} active={kind === k}>
                {SUPPORT_KINDS[k].label}
              </Chip>
            ))}
          </nav>
          {tickets.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma solicitação com esse filtro.</p>
          ) : (
            <ul className="divide-y divide-line">
              {tickets.map((t) => (
                <li key={t.id}>
                  <Link href={`/admin/suporte/${t.id}`} className="-mx-2 block rounded-2xl px-2 py-3 hover:bg-surface-2">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                      {t.subject}
                      <Badge tone={SUPPORT_STATUS[t.status]?.tone}>{SUPPORT_STATUS[t.status]?.label ?? t.status}</Badge>
                      <Badge>{SUPPORT_KINDS[t.kind]?.label ?? t.kind}</Badge>
                    </span>
                    <span className="mt-0.5 block text-xs text-dim">
                      {t.userName} · {t.messages} {t.messages === 1 ? "mensagem" : "mensagens"} · atualizada em {fmt.format(t.updatedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader label="Voluntário" title="Avaliações do app" />
        <CardBody>
          {ratings.count === 0 ? (
            <p className="text-sm text-muted">Nenhuma avaliação de contas reais ainda.</p>
          ) : (
            <div className="grid gap-6 md:grid-cols-[220px_1fr]">
              <div>
                <p className="num text-5xl font-bold text-fg">{ratings.average?.toLocaleString("pt-BR")}</p>
                <p className="mt-1 text-sm text-muted">
                  média de {ratings.count} {ratings.count === 1 ? "avaliação" : "avaliações"} (contas de teste fora)
                </p>
                <table className="mt-3 w-full text-xs">
                  <caption className="sr-only">Avaliações por nota</caption>
                  <tbody>
                    {[5, 4, 3, 2, 1].map((s) => (
                      <tr key={s}>
                        <th scope="row" className="w-10 py-0.5 text-left font-semibold text-muted">
                          {s} <Star className="inline size-3 fill-gold text-gold" aria-label="estrelas" />
                        </th>
                        <td className="py-0.5">
                          <div className="h-2 rounded-full bg-surface-3">
                            <div className="h-2 rounded-full bg-accent" style={{ width: `${(ratings.distribution[s - 1]! / maxDist) * 100}%` }} />
                          </div>
                        </td>
                        <td className="w-8 py-0.5 text-right tabular-nums text-fg">{ratings.distribution[s - 1]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <p className="label-caps mb-2">Comentários recentes (sem nomes)</p>
                {ratings.comments.length === 0 ? (
                  <p className="text-sm text-muted">Sem comentários.</p>
                ) : (
                  <ul className="space-y-2">
                    {ratings.comments.map((c, i) => (
                      <li key={i} className="rounded-2xl border border-line bg-surface-2 px-3 py-2 text-sm text-fg">
                        <span className="mr-2 font-semibold text-gold">{c.score}★</span>
                        {c.comment}
                        <span className="ml-2 text-xs text-dim">{fmt.format(c.at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
