import { Fingerprint } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { PageHeader } from "@/components/ui/page-header";
import { recentSecurityEvents, SECURITY_EVENTS, type SecurityEvent } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/admin/auth";
import { passkeyProvider } from "@/lib/admin/passkey-labels";
import { listPasskeys, MAX_PASSKEYS } from "@/lib/admin/passkeys";
import { RenamePasskeyForm } from "../../_components/mfa-forms";
import { AddPasskey, RevokePasskeyButton } from "../../_components/passkey-client";

export const metadata: Metadata = { title: "Dispositivos" };
export const dynamic = "force-dynamic";

const CONFIRM = "/admin/verificar?confirmar=1&next=/admin/dispositivos";
const DETAIL_LABEL: Record<string, string> = { metodo: "forma", aparelho: "aparelho", navegador: "em", motivo: "motivo", de: "de", para: "para" };

/** Aparelhos autorizados (passkeys) da própria conta: consultar, cadastrar, renomear e revogar. */
export default async function AdminDevicesPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  const admin = await requireAdmin({ voltar: "/admin/dispositivos" });
  const [all, events] = await Promise.all([listPasskeys(admin.id), recentSecurityEvents(admin.id)]);
  const active = all.filter((p) => !p.revokedAt);
  const revoked = all.filter((p) => p.revokedAt);
  const { recent } = admin.security;
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Administração" title="Dispositivos" subtitle="Aparelhos que abrem o painel com Face ID, digital, Windows Hello ou bloqueio de tela. Só a chave pública fica guardada aqui; a biometria nunca sai do aparelho." />

      {!recent && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
          <p className="text-sm text-muted">Para cadastrar ou revogar aparelhos, confirme de novo que é você.</p>
          <Link href={CONFIRM} className={buttonClasses("primary", "md")}>
            Verificar identidade
          </Link>
        </div>
      )}

      <Card>
        <CardHeader label={`${active.length} de ${MAX_PASSKEYS}`} title="Aparelhos autorizados" />
        <CardBody>
          {active.length === 0 ? (
            <EmptyState compact icon={<Fingerprint />} title="Nenhum aparelho autorizado" description="Cadastre este aparelho para não precisar mais digitar códigos." />
          ) : (
            <ul className="divide-y divide-line" aria-label="Aparelhos autorizados">
              {active.map((p) => (
                <li key={p.id} data-passkey={p.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                      {p.label}
                      {p.synced ? <Badge tone="accent">Sincronizada</Badge> : <Badge>Só neste aparelho</Badge>}
                    </p>
                    <p className="text-xs text-dim">
                      {passkeyProvider(p.aaguid) ? `${passkeyProvider(p.aaguid)} · ` : ""}Cadastrada em {fmt.format(p.createdAt)} · {p.lastUsedAt ? `usada em ${fmt.format(p.lastUsedAt)}` : "ainda não usada"}
                    </p>
                    <RenamePasskeyForm id={p.id} label={p.label} />
                  </div>
                  {recent && <RevokePasskeyButton id={p.id} label={p.label} last={active.length === 1 && admin.security.totp !== "ativo"} />}
                </li>
              ))}
            </ul>
          )}
          {revoked.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer list-none font-semibold text-muted underline underline-offset-2 marker:content-none">Revogados ({revoked.length})</summary>
              <ul className="mt-2 space-y-1 text-xs text-dim" aria-label="Aparelhos revogados">
                {revoked.map((p) => (
                  <li key={p.id}>
                    {p.label} · revogado em {fmt.format(p.revokedAt!)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </CardBody>
      </Card>

      {recent && active.length < MAX_PASSKEYS && (
        <Card>
          <CardHeader label="Adicionar" title="Cadastrar outro aparelho" />
          <CardBody className="space-y-4">
            <p className="text-sm leading-relaxed text-muted">
              Abra esta página no aparelho que quer cadastrar. Uma passkey sincronizada (pelo iCloud ou pelo Google, por exemplo) já vale nos outros aparelhos da mesma conta.
            </p>
            <AddPasskey />
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader label="Segurança" title="Atividade recente da sua conta" />
        <CardBody>
          {events.length === 0 ? (
            <p className="text-sm text-muted">Nenhum evento registrado ainda.</p>
          ) : (
            <ul className="divide-y divide-line" aria-label="Atividade de segurança">
              {events.map((e) => (
                <li key={e.id} className="py-2.5">
                  <p className="text-sm text-fg">{SECURITY_EVENTS[e.action as SecurityEvent] ?? e.action}</p>
                  <p className="text-xs text-dim">
                    {fmt.format(e.createdAt)}
                    {Object.entries(e.details)
                      .filter(([k, v]) => DETAIL_LABEL[k] && typeof v === "string")
                      .map(([k, v]) => ` · ${DETAIL_LABEL[k]}: ${String(v).replaceAll("_", " ")}`)
                      .join("")}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[13px] text-muted">
            Não reconhece algum? Revogue o aparelho e renove as chaves em{" "}
            <Link href="/admin/seguranca" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
              Segurança
            </Link>
            .
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
