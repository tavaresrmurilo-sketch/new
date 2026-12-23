import { count, desc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { db } from "@/lib/db";
import { adminAuditLog } from "@/lib/db/schema";
import { logAdminView } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Auditoria" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function AdminAuditPage({ searchParams }: PageProps<"/admin/auditoria">) {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await logAdminView(await requireAdmin(), "viu_auditoria");
  const sp = await searchParams;
  const page = Math.max(1, Number(typeof sp.p === "string" ? sp.p : 1) || 1);
  const [rows, [total]] = await Promise.all([
    db.select().from(adminAuditLog).orderBy(desc(adminAuditLog.createdAt)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(adminAuditLog),
  ]);
  const pages = Math.max(1, Math.ceil((total?.n ?? 0) / PAGE_SIZE));
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Auditoria" subtitle="Toda ação, consulta a dados de pessoas e tentativa recusada fica registrada: quem, quando e em qual conta." />
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Registro de ações administrativas</caption>
            <thead className="border-b border-line text-left text-[11px] uppercase tracking-wider text-dim">
              <tr>
                <th className="px-4 py-3 font-semibold">Quando</th>
                <th className="px-4 py-3 font-semibold">Administrador</th>
                <th className="px-4 py-3 font-semibold">Ação</th>
                <th className="px-4 py-3 font-semibold">Conta</th>
                <th className="px-4 py-3 font-semibold">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 tabular-nums text-muted">{fmt.format(r.createdAt)}</td>
                  <td className="px-4 py-2.5 text-fg">{r.adminEmail ?? "—"}</td>
                  <td className="px-4 py-2.5 text-fg">{r.action.replaceAll("_", " ")}</td>
                  <td className="px-4 py-2.5">
                    {r.targetUserId ? (
                      <Link href={`/admin/usuarios/${r.targetUserId}`} className="font-mono text-xs text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                        {r.targetUserId.slice(0, 8)}
                      </Link>
                    ) : (
                      <span className="text-dim">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-muted">{Object.keys(r.details).length ? JSON.stringify(r.details) : ""}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    Nenhuma ação registrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <nav className="flex items-center justify-between text-sm" aria-label="Paginação">
        <span className="text-muted">
          Página {page} de {pages}
        </span>
        <div className="flex gap-2">
          {page > 1 && (
            <Link href={`/admin/auditoria?p=${page - 1}`} className="rounded-xl border border-line px-3 py-1.5 font-semibold text-fg hover:bg-surface-2">
              Anterior
            </Link>
          )}
          {page < pages && (
            <Link href={`/admin/auditoria?p=${page + 1}`} className="rounded-xl border border-line px-3 py-1.5 font-semibold text-fg hover:bg-surface-2">
              Próxima
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}
