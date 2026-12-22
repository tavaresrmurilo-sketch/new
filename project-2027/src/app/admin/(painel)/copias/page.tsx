import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireAdmin } from "@/lib/admin/auth";
import { BACKUP_KEYS, backupKeyNames, copiesStatus, DATABASE_COPY_MAX_AGE_DAYS, type CopiesStatus } from "@/lib/admin/backups";
import { serverTokenConfigured } from "@/lib/admin/mfa";
import { encryptionStatus } from "@/lib/data-crypto-job";
import { CheckDatabaseCopy, CheckKeyCopyForm, CreateKeyCopyForm, DownloadDatabaseCopy } from "../../_components/copias-client";

export const metadata: Metadata = { title: "Cópias de segurança" };
export const dynamic = "force-dynamic";

const CONFIRM = "/admin/verificar?confirmar=1&next=/admin/copias";
const KEYS_STATE: Record<CopiesStatus["keys"], { tone: "ok" | "warn" | "danger"; label: string }> = {
  conferida: { tone: "ok", label: "Conferida" },
  desatualizada: { tone: "danger", label: "Desatualizada" },
  nao_conferida: { tone: "warn", label: "Falta conferir" },
  nenhuma: { tone: "danger", label: "Nenhuma cópia" },
};

/** Cópias guardadas com quem administra: as chaves do servidor e o banco, sempre cifrados. */
export default async function AdminBackupsPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  const admin = await requireAdmin({ voltar: "/admin/copias" });
  const [status, encryption] = await Promise.all([copiesStatus(), encryptionStatus()]);
  const { recent } = admin.security;
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  const n = (v: number) => v.toLocaleString("pt-BR");
  const present = new Set(backupKeyNames());
  const late = status.databaseAgeDays === null || status.databaseAgeDays > DATABASE_COPY_MAX_AGE_DAYS;
  const keysState = KEYS_STATE[status.keys];
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Administração"
        title="Cópias de segurança"
        subtitle="Com estes dois arquivos guardados fora do servidor, dá para refazer o app mesmo perdendo a Vercel ou a Neon. Os dois são cifrados."
      />

      {!recent && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
          <p className="text-sm text-muted">Para criar ou conferir cópias, confirme de novo que é você.</p>
          <Link href={CONFIRM} className={buttonClasses("primary", "md")}>
            Verificar identidade
          </Link>
        </div>
      )}

      <Card>
        <CardHeader label="Chaves do servidor" title="Cópia das chaves" />
        <CardBody className="space-y-4">
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted" role="status">
            <Badge tone={keysState.tone}>{keysState.label}</Badge>
            {status.keys === "conferida" && status.keysCheckedAt && `Em ${fmt.format(status.keysCheckedAt)}. As chaves continuam as mesmas.`}
            {status.keys === "desatualizada" && "As chaves mudaram depois da última cópia conferida: crie outra."}
            {status.keys === "nao_conferida" && status.keysCreatedAt && `Criada em ${fmt.format(status.keysCreatedAt)}. Confira o arquivo guardado abaixo.`}
            {status.keys === "nenhuma" && "Sem ela, perder a Vercel significa perder o que as chaves abrem."}
          </p>
          <ul className="space-y-1 text-[13px] text-muted" aria-label="Chaves incluídas na cópia">
            {BACKUP_KEYS.filter((k) => present.has(k.name)).map((k) => (
              <li key={k.name}>
                <span className="font-mono text-xs text-fg">{k.name}</span> · {k.use}
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-muted">As chaves da Brevo, do Google e da Cloudflare ficam de fora: cada serviço emite uma nova quando for preciso.</p>
          {recent &&
            (serverTokenConfigured() ? (
              <>
                <CreateKeyCopyForm />
                <CheckKeyCopyForm />
              </>
            ) : (
              <p className="text-sm text-muted">Para criar a cópia, cadastre o ADMIN_SETUP_TOKEN na Vercel e publique de novo.</p>
            ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader label="Contas e registros" title="Cópia do banco" />
        <CardBody className="space-y-4">
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted" role="status">
            <Badge tone={late ? "warn" : "ok"}>{status.databaseCreatedAt ? (late ? "Atrasada" : "Em dia") : "Nenhuma cópia"}</Badge>
            {status.databaseCreatedAt
              ? `Última em ${fmt.format(status.databaseCreatedAt)}${status.databaseRows !== null ? `, com ${n(status.databaseRows)} registros` : ""}.${status.databaseCheckedAt && status.databaseCheckedAt >= status.databaseCreatedAt ? " Arquivo conferido." : ""}`
              : "A Neon guarda só as últimas horas, na mesma conta."}
          </p>
          <p className="text-[13px] leading-relaxed text-muted">
            Crie uma por semana e guarde fora do celular (iCloud Drive, Google Drive ou computador). O arquivo só abre com a cópia das chaves. Ele tem dados pessoais de todas as contas: não envie a ninguém e apague as cópias
            antigas depois de 30 dias.
          </p>
          {!encryption.kid ? (
            <p className="text-sm text-muted">Para criar a cópia do banco, cadastre a DATA_ENCRYPTION_KEY na Vercel e publique de novo.</p>
          ) : (
            recent && (
              <div className="space-y-4">
                <DownloadDatabaseCopy />
                <CheckDatabaseCopy />
              </div>
            )
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader label="Banco de dados" title="Dados pessoais cifrados" />
        <CardBody className="space-y-3">
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted" role="status">
            <Badge tone={encryption.mode === "ativa" ? (encryption.plain === 0 ? "ok" : "warn") : "neutral"}>
              {encryption.mode === "ativa" ? "Ativa" : encryption.mode === "desfazer" ? "Sendo desfeita" : "Desligada"}
            </Badge>
            {n(encryption.encrypted)} {encryption.encrypted === 1 ? "dado cifrado" : "dados cifrados"} · {n(encryption.plain)} sem cifra
            {encryption.kid && ` · chave ${encryption.kid}${status.dataKeyVerified ? " (cópia conferida)" : " (sem cópia conferida)"}`}
          </p>
          <p className="text-[13px] leading-relaxed text-muted">
            Diário, conversas com o assistente, peso, altura, sono, check-ins, anotações de saúde, alergias, suporte, tarefas e compromissos são gravados cifrados: quem só tiver acesso ao banco não lê nada disso.{" "}
            {encryption.mode !== "ativa" && "Para ligar, confira a cópia das chaves e defina DATA_ENCRYPTION=ativa na Vercel. "}O que já existe é convertido na tarefa diária.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader label="Se algo der errado" title="Como recuperar" />
        <CardBody>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
            <li>Abra o arquivo das chaves com a sua senha. Ele funciona sem internet.</li>
            <li>Crie um banco PostgreSQL novo e devolva a cópia do banco com o comando do guia.</li>
            <li>Cadastre as chaves na hospedagem nova, emita as dos provedores e publique o app.</li>
          </ol>
          <p className="mt-3 text-[13px] text-muted">
            O passo a passo completo está em <span className="font-mono text-xs">docs/recuperacao-de-desastre.md</span>, no repositório. Guarde uma cópia dele junto com os arquivos.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
