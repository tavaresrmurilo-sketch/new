import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { noticeTime, publicUrl, requestDevice } from "@/lib/auth/account-email";
import { afterResponse } from "@/lib/after-response";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { emailAvailable, sendEmail } from "@/lib/email/send";
import { accessNoticeEmail, firstName } from "@/lib/email/templates";

const DEFAULT_ADVICE = "Se ninguém da equipe fez isso, revogue os aparelhos desconhecidos, gere novos códigos de recuperação e siga o plano de incidentes.";
const SERVER_ADVICE = "Se ninguém da equipe fez isso, revogue os aparelhos desconhecidos, troque o ADMIN_SETUP_TOKEN e as chaves na Vercel e siga o plano de incidentes.";

/**
 * Mudanças no acesso ao painel e cópias dos dados: todos os administradores recebem um e-mail, mesmo
 * quando foi um deles. É o que permite perceber um acesso indevido sem ficar olhando a auditoria.
 */
const NOTICES: Record<string, { subject: string; did: string; ifNot?: string }> = {
  cadastrou_passkey: { subject: "Aparelho novo autorizado no painel", did: "autorizou um aparelho novo a entrar no painel" },
  revogou_passkey: { subject: "Aparelho revogado no painel", did: "revogou um aparelho do painel" },
  ativou_2fa: { subject: "Autenticador configurado no painel", did: "configurou um aplicativo autenticador para o painel" },
  renovou_autenticador: { subject: "Chave do autenticador renovada", did: "renovou a chave do aplicativo autenticador do painel" },
  gerou_novos_codigos_2fa: { subject: "Novos códigos de recuperação do painel", did: "gerou novos códigos de recuperação do painel" },
  usou_codigo_de_recuperacao_2fa: { subject: "Código de recuperação usado no painel", did: "entrou no painel com um código de recuperação" },
  usou_token_do_servidor: { subject: "Token do servidor usado no painel", did: "entrou no painel com o token do servidor", ifNot: SERVER_ADVICE },
  ativou_primeiro_admin: { subject: "Administração ativada", did: "ativou a administração com o token do servidor", ifNot: SERVER_ADVICE },
  concedeu_admin: { subject: "Nova conta administradora", did: "tornou outra conta administradora" },
  retirou_admin: { subject: "Papel de administrador retirado", did: "retirou o papel de administrador de uma conta" },
  criou_copia_das_chaves: { subject: "Cópia das chaves criada no painel", did: "criou uma cópia cifrada das chaves do servidor", ifNot: SERVER_ADVICE },
  criou_copia_do_banco: { subject: "Cópia do banco criada no painel", did: "criou uma cópia cifrada do banco", ifNot: SERVER_ADVICE },
};

export async function noticeAdmins(adminId: string, action: string): Promise<void> {
  const notice = NOTICES[action];
  if (!notice || !emailAvailable()) return;
  const device = await requestDevice();
  const when = noticeTime();
  afterResponse("aviso-de-seguranca", async () => {
    const [author] = await db.select({ name: users.name }).from(users).where(eq(users.id, adminId)).limit(1);
    const admins = await db.select({ email: users.email }).from(users).where(and(eq(users.role, "admin"), isNull(users.suspendedAt)));
    const mail = accessNoticeEmail({
      subject: notice.subject,
      did: `${firstName(author?.name)} ${notice.did}`,
      when,
      device,
      button: { label: "Não reconheço: ver aparelhos", url: publicUrl("/admin/dispositivos") },
      ifNot: notice.ifNot ?? DEFAULT_ADVICE,
    });
    await Promise.all(admins.map((a) => sendEmail({ kind: "seguranca", to: a.email, ...mail })));
  });
}
