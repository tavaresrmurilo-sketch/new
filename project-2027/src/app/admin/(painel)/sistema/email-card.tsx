import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { DELIVERY_LABEL, isFreeMailbox, type DeliveryState } from "@/lib/email/delivery-state";
import { EMAIL_FAILURE_HELP, type EmailFailureCode } from "@/lib/email/errors";
import { newcomerDailyLimit, type RecentEmail } from "@/lib/email/send";
import { brevoKeyKind, emailConfig, emailDailyLimit, emailFromVariable } from "@/lib/env";
import { sendAdminTestEmail, testEmailConnection } from "../../actions";

const KIND_LABEL: Record<string, string> = {
  verificacao: "Confirmação de e-mail",
  conta_existente: "Aviso de conta existente",
  seguranca: "Aviso de segurança",
  nova_senha: "Nova senha",
  senha_alterada: "Senha alterada",
  responsavel: "Autorização do responsável",
  familia: "Convite do painel da família",
  codigo: "Código de acesso",
  codigo_novo: "Código de acesso (e-mail sem conta)",
  comunicado: "Comunicado",
  teste: "Teste do painel",
};

const SEND_STATUS: Record<string, { tone: "ok" | "warn" | "danger" | "neutral"; label: string }> = {
  enviado: { tone: "ok", label: "Aceito" },
  erro: { tone: "danger", label: "Falhou" },
  limite: { tone: "warn", label: "Teto diário" },
};

const DELIVERY_TONE: Record<DeliveryState, "ok" | "warn" | "danger"> = { entregue: "ok", adiado: "warn", falhou: "danger", spam: "warn" };

/** Configuração (sem a chave), testes de conexão e de envio e os últimos envios, sem endereços. */
export function EmailCard({ recent }: { recent: RecentEmail[] }) {
  const cfg = emailConfig();
  const fromVariable = emailFromVariable();
  const keyKind = brevoKeyKind();
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <Card>
      <div id="emails" className="scroll-mt-28" />
      <CardHeader label="E-mails transacionais" title={cfg ? `Envio pela ${cfg.provider === "brevo" ? "Brevo" : "Resend"}` : "Envio de e-mails desligado"} />
      <CardBody>
        {cfg ? (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-dim">Remetente</dt>
              <dd className="break-all text-fg">
                {cfg.fromName} &lt;{cfg.fromEmail}&gt;
              </dd>
            </div>
            <div>
              <dt className="text-xs text-dim">Limite diário do app</dt>
              <dd className="text-fg">
                {emailDailyLimit()} e-mails, até {newcomerDailyLimit()} deles para endereços sem conta (plano gratuito da Brevo: 300)
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-muted">
            Sem provedor configurado: cadastro, nova senha e autorização do responsável funcionam sem e-mail. Configure BREVO_API_KEY e EMAIL_FROM nas variáveis do servidor.
          </p>
        )}

        <ul className="mt-3 space-y-2 text-xs leading-relaxed">
          {fromVariable === "EMAIL_FORM" && (
            <li className="rounded-xl border border-warn-line bg-warn-soft px-3 py-2 text-fg">
              O remetente está na variável <code>EMAIL_FORM</code> (com as letras trocadas). O app aceita esse nome, mas o certo é <code>EMAIL_FROM</code>. Para corrigir, crie EMAIL_FROM na Vercel com o mesmo valor,
              apague EMAIL_FORM e publique de novo (variáveis sensíveis não podem ser renomeadas).
            </li>
          )}
          {keyKind === "smtp" && (
            <li className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-fg">
              BREVO_API_KEY contém a chave SMTP (começa com xsmtpsib-). Use a chave de API (começa com xkeysib-).
            </li>
          )}
          {cfg && isFreeMailbox(cfg.fromEmail) && (
            <li className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-muted">
              O remetente é de um provedor gratuito ({cfg.fromEmail.split("@")[1]}). Para cumprir as regras de autenticação (DMARC) do Gmail e do Yahoo, a Brevo pode exibir outro endereço como remetente, e
              parte dos e-mails pode ir para o spam. Para a melhor entrega, use um domínio próprio autenticado na Brevo.
            </li>
          )}
        </ul>

        {cfg && (
          <div className="mt-4 flex flex-wrap gap-2">
            <ActionButton action={testEmailConnection} variant="secondary" size="sm">
              Testar conexão com a Brevo
            </ActionButton>
            <ActionButton action={sendAdminTestEmail} variant="secondary" size="sm">
              Enviar e-mail de teste para mim
            </ActionButton>
          </div>
        )}

        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Últimos envios</p>
          {recent.length === 0 ? (
            <p className="text-sm text-muted">Nenhum e-mail real enviado ainda (os de contas de teste não saem do servidor).</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <caption className="sr-only">Últimos e-mails enviados: tipo, aceite do provedor, entrega e falhas (sem endereços)</caption>
                <thead className="text-left text-[11px] uppercase tracking-wider text-dim">
                  <tr>
                    <th className="py-2 font-semibold">Quando</th>
                    <th className="py-2 font-semibold">Tipo</th>
                    <th className="py-2 font-semibold">Envio</th>
                    <th className="py-2 font-semibold">Entrega</th>
                    <th className="py-2 font-semibold">Detalhe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {recent.map((e) => {
                    const status = SEND_STATUS[e.status] ?? { tone: "neutral" as const, label: e.status };
                    const help = e.errorCode && e.errorCode in EMAIL_FAILURE_HELP ? EMAIL_FAILURE_HELP[e.errorCode as EmailFailureCode] : null;
                    const delivery = e.delivery as DeliveryState | null;
                    return (
                      <tr key={e.id} className="align-top">
                        <td className="whitespace-nowrap py-2 pr-3 text-xs text-muted">{fmt.format(e.createdAt)}</td>
                        <td className="py-2 pr-3 text-fg">{KIND_LABEL[e.kind] ?? e.kind}</td>
                        <td className="py-2 pr-3">
                          <Badge tone={status.tone}>{status.label}</Badge>
                          {e.attempts > 1 && <span className="ml-1 text-[11px] text-dim">2 tentativas</span>}
                        </td>
                        <td className="py-2 pr-3">
                          {e.status !== "enviado" ? (
                            <span className="text-xs text-dim">—</span>
                          ) : delivery && delivery in DELIVERY_LABEL ? (
                            <Badge tone={DELIVERY_TONE[delivery]}>{DELIVERY_LABEL[delivery]}</Badge>
                          ) : (
                            <span className="text-xs text-dim">{e.hasProviderId ? "Aguardando a Brevo" : "Sem acompanhamento"}</span>
                          )}
                        </td>
                        <td className="py-2 text-xs text-muted">
                          {help ?? e.deliveryDetail ?? ""}
                          {e.error && <span className="mt-0.5 block break-all text-[11px] text-dim">{e.error}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-dim">
            “Aceito” quer dizer que a Brevo recebeu o e-mail para envio; a entrega na caixa do destinatário é consultada na Brevo a cada 15 minutos, por até 3 dias.
          </p>
        </div>
      </CardBody>
    </Card>
  );
}
