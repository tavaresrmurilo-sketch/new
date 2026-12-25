import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireAdmin } from "@/lib/admin/auth";
import { BACKUP_KEYS, backupKeyNames, copiesStatus, DATABASE_COPY_MAX_AGE_DAYS, isPreview } from "@/lib/admin/backups";
import { copyHeadline, copySteps } from "@/lib/admin/copy-steps";
import { recoveryCodesLeft, serverTokenConfigured } from "@/lib/admin/mfa";
import { noticeTime } from "@/lib/auth/account-email";
import { encryptionStatus } from "@/lib/data-crypto-job";
import { CopiesFlow } from "../../_components/copias-client";

export const metadata: Metadata = { title: "Cópias de segurança" };
export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const clock = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: "America/Sao_Paulo" });

/** Cópias guardadas com quem administra: as chaves do servidor e o banco, sempre cifrados. */
export default async function AdminBackupsPage() {
  // A checagem fica na própria página (o layout pode não rodar de novo numa navegação).
  const admin = await requireAdmin({ voltar: "/admin/copias" });
  const [status, encryption, codes] = await Promise.all([copiesStatus(), encryptionStatus(), recoveryCodesLeft(admin.id)]);
  const { passkeys, totp, recentUntil } = admin.security;
  const n = (v: number) => v.toLocaleString("pt-BR");
  const present = new Set(backupKeyNames());
  const steps = copySteps(status, noticeTime);
  const renewOn = status.databaseCheckedCopyAt ? new Date(status.databaseCheckedCopyAt.getTime() + DATABASE_COPY_MAX_AGE_DAYS * 86_400_000) : null;
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Administração"
        title="Cópias de segurança"
        subtitle="Com estes dois arquivos guardados fora do servidor, dá para refazer o app mesmo perdendo a Vercel ou a Neon. Os dois são cifrados."
      />

      {isPreview() && (
        <p className="rounded-2xl border border-warn-line bg-warn-soft px-4 py-3 text-sm leading-relaxed text-fg" role="note">
          Você está na prévia, com banco e chaves de teste. As cópias feitas aqui servem para experimentar e não valem para o app oficial.
        </p>
      )}

      <Card>
        <CardHeader label="Passo a passo" />
        <CardBody>
          <CopiesFlow
            steps={steps}
            headline={copyHeadline(steps)}
            nextDatabaseCopy={renewOn && day.format(renewOn)}
            identity={{ methods: { passkey: passkeys > 0, app: totp === "ativo", codes: codes > 0 }, until: recentUntil?.getTime() ?? null, untilText: recentUntil && clock.format(recentUntil) }}
            canCreateKeys={serverTokenConfigured()}
            canCreateDatabase={encryption.kid !== null}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader label="Os dois arquivos" title="O que cada um guarda" />
        <CardBody className="space-y-4 text-[13px] leading-relaxed text-muted">
          <div>
            <p className="text-sm font-semibold text-fg">Arquivo das chaves (.html)</p>
            <ul className="mt-1.5 space-y-1" aria-label="Chaves incluídas na cópia">
              {BACKUP_KEYS.filter((k) => present.has(k.name)).map((k) => (
                <li key={k.name}>
                  <span className="break-all font-mono text-xs text-fg">{k.name}</span> · {k.use}
                </li>
              ))}
            </ul>
            <p className="mt-1.5">As chaves da Brevo, do Google e da Cloudflare ficam de fora: cada serviço emite uma nova quando for preciso. Só é preciso refazer este arquivo se alguma chave mudar.</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-fg">Cópia do banco (.p27)</p>
            <p className="mt-1.5">
              Todas as contas e registros. A Neon guarda só as últimas horas, na mesma conta, então crie uma por semana e guarde fora do celular (iCloud Drive, Google Drive ou computador). Apague as antigas depois de 30 dias.
            </p>
          </div>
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
            {encryption.mode !== "ativa" && (status.dataKeyVerified ? "O arquivo das chaves já foi conferido: para ligar, defina DATA_ENCRYPTION=ativa na Vercel. " : "Para ligar, confira o arquivo das chaves (etapa 2) e defina DATA_ENCRYPTION=ativa na Vercel. ")}O que já existe é
            convertido na tarefa diária.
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
