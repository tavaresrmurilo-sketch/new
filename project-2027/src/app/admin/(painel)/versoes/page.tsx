import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { listReleases, markRunningRelease, runningCommit } from "@/lib/admin/releases";
import { ReleaseNotesForm } from "../../_components/forms";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Versões" };
export const dynamic = "force-dynamic";

export default async function AdminReleasesPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await requireAdmin();
  await markRunningRelease();
  const [releases, running] = [await listReleases(), runningCommit()];
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Administração"
        title="Versões"
        subtitle="Cada deploy na Vercel registra a versão (commit) automaticamente. Escreva as novidades em linguagem simples para aparecerem na central de ajuda."
      />
      <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
        Versão no ar agora: <strong className="text-fg">{running ? running.slice(0, 7) : "local (fora da Vercel)"}</strong>
      </p>
      <Card>
        <CardHeader label="Histórico" title="Versões publicadas" />
        <CardBody>
          {releases.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma versão registrada ainda (o registro começa no próximo deploy).</p>
          ) : (
            <ul className="divide-y divide-line">
              {releases.map((r) => (
                <li key={r.id} className="space-y-2 py-3">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <code className="rounded bg-surface-3 px-1.5 py-0.5 text-xs text-fg">{r.version}</code>
                    <span className="font-semibold text-fg">{r.title}</span>
                    {running && r.commitSha === running ? <Badge tone="ok">No ar</Badge> : r.liveAt ? <Badge>Publicada</Badge> : <Badge tone="warn">Só o build</Badge>}
                    {r.environment !== "production" && <Badge>{r.environment}</Badge>}
                  </p>
                  <p className="text-xs text-dim">
                    Build em {fmt.format(r.builtAt)}
                    {r.liveAt ? ` · no ar desde ${fmt.format(r.liveAt)}` : ""}
                    {r.branch ? ` · ${r.branch}` : ""}
                  </p>
                  {r.environment === "production" && <ReleaseNotesForm id={r.id} notes={r.notes} />}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
