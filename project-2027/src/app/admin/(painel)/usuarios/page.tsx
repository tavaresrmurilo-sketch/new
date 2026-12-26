import { and, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Link from "@/components/ui/link";
import { PageHeader } from "@/components/ui/page-header";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { logAdminView } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Usuários" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/usuarios">) {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  await logAdminView(await requireAdmin(), "viu_contas");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const page = Math.max(1, Number(typeof sp.p === "string" ? sp.p : 1) || 1);
  // Contas de teste (automáticas, com e-mail de domínio de teste) ficam ocultas na lista geral;
  // a busca por nome ou e-mail encontra também essas contas (com a marca "Conta de teste").
  const showTests = sp.testes === "1";
  const includeTests = showTests || q.length > 0;
  const where = and(q ? or(ilike(users.email, `%${q}%`), ilike(users.name, `%${q}%`)) : undefined, includeTests ? undefined : eq(users.isTest, false));
  const lastSeen = sql<Date | null>`(select max(s.last_seen_at) from sessions s where s.user_id = ${users.id})`;
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
        role: users.role,
        plan: users.plan,
        suspendedAt: users.suspendedAt,
        emailVerifiedAt: users.emailVerifiedAt,
        isTest: users.isTest,
        lastSeen,
      })
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(users).where(where),
  ]);
  const pages = Math.max(1, Math.ceil((total?.n ?? 0) / PAGE_SIZE));
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
  const link = (p: number, tests = showTests) => `/admin/usuarios?${new URLSearchParams({ ...(q ? { q } : {}), ...(tests ? { testes: "1" } : {}), p: String(p) }).toString()}`;
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Usuários" subtitle="Dados de cadastro para suporte. Informações de saúde não ficam visíveis aqui." />
      {sp.excluida === "1" && <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">Conta excluída.</p>}
      <form className="flex gap-2" action="/admin/usuarios">
        <label htmlFor="busca" className="sr-only">
          Buscar por nome ou e-mail
        </label>
        <input
          id="busca"
          name="q"
          defaultValue={q}
          placeholder="Buscar por nome ou e-mail"
          className="h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface px-4 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
        />
        {showTests && <input type="hidden" name="testes" value="1" />}
        <button type="submit" className={buttonClasses("secondary", "md")}>
          Buscar
        </button>
      </form>
      {q ? (
        <p className="text-xs text-dim">A busca inclui as contas de teste (marcadas e fora das métricas).</p>
      ) : (
        <p className="text-xs text-dim">
          {showTests ? "Mostrando também as contas de teste (fora das métricas). " : "Contas de teste estão ocultas e fora das métricas. "}
          <Link href={link(1, !showTests)} className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
            {showTests ? "Ocultar contas de teste" : "Mostrar contas de teste"}
          </Link>
        </p>
      )}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Lista de contas</caption>
            <thead className="border-b border-line text-left text-xs text-dim">
              <tr>
                <th className="px-4 py-3 font-semibold">Pessoa</th>
                <th className="px-4 py-3 font-semibold">Cadastro</th>
                <th className="px-4 py-3 font-semibold">Último acesso</th>
                <th className="px-4 py-3 font-semibold">Plano</th>
                <th className="px-4 py-3 font-semibold">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((u) => (
                <tr key={u.id} className="hover:bg-surface-2/60">
                  <td className="px-4 py-3">
                    <Link href={`/admin/usuarios/${u.id}`} className="font-semibold text-fg hover:text-go">
                      {u.name}
                    </Link>
                    <p className="text-xs text-dim">{u.email}</p>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted">{fmt.format(u.createdAt)}</td>
                  <td className="px-4 py-3 tabular-nums text-muted">{u.lastSeen ? fmt.format(new Date(u.lastSeen)) : "—"}</td>
                  <td className="px-4 py-3">
                    <Badge tone={u.plan === "premium" ? "gold" : "neutral"}>{u.plan === "premium" ? "Premium" : "Free"}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {u.role === "admin" && <Badge tone="accent">Admin</Badge>}
                      {u.isTest && <Badge tone="warn">Conta de teste</Badge>}
                      {u.suspendedAt ? <Badge tone="danger">Suspensa</Badge> : <Badge tone="ok">Ativa</Badge>}
                      {!u.emailVerifiedAt && <Badge tone="warn">E-mail não confirmado</Badge>}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    Nenhuma conta encontrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <nav className="flex items-center justify-between text-sm" aria-label="Paginação">
        <span className="text-muted">
          {total?.n ?? 0} {total?.n === 1 ? "conta" : "contas"} · página {page} de {pages}
        </span>
        <div className="flex gap-2">
          {page > 1 && (
            <Link href={link(page - 1)} className="rounded-xl border border-line px-3 py-1.5 font-semibold text-fg hover:bg-surface-2">
              Anterior
            </Link>
          )}
          {page < pages && (
            <Link href={link(page + 1)} className="rounded-xl border border-line px-3 py-1.5 font-semibold text-fg hover:bg-surface-2">
              Próxima
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}
