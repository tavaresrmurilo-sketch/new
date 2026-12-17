/**
 * Falhas de envio de e-mail, traduzidas a partir da resposta do provedor (Brevo ou Resend).
 * Funções puras: nada de rede nem banco, para testar cada caso sem depender do provedor.
 * O texto guardado no registro nunca leva a chave da API nem endereços de e-mail.
 */

export type EmailFailureCode =
  | "ip_bloqueado"
  | "chave_invalida"
  | "sem_permissao"
  | "conta_inativa"
  | "remetente_invalido"
  | "destinatario_invalido"
  | "sem_creditos"
  | "excesso_pedidos"
  | "indisponivel"
  | "tempo_esgotado"
  | "rede"
  | "requisicao_invalida"
  | "desconhecido";

export type EmailFailure = {
  code: EmailFailureCode;
  /** Status HTTP da resposta (null quando nem houve resposta). */
  status: number | null;
  /** Vale tentar de novo logo em seguida (instabilidade passageira). */
  retryable: boolean;
  /** Resumo da mensagem do provedor, sem e-mails. */
  detail: string;
  /** Código de erro devolvido pelo provedor (ex.: "duplicate_parameter"), quando houver. */
  providerCode?: string;
};

/** O que fazer em cada caso (mostrado no painel administrativo). */
export const EMAIL_FAILURE_HELP: Record<EmailFailureCode, string> = {
  ip_bloqueado:
    "A Brevo bloqueou o IP do servidor. Na Brevo, abra Segurança → IPs autorizados e desative o bloqueio de IPs não reconhecidos (os servidores da Vercel mudam de IP a cada execução).",
  chave_invalida: "A Brevo recusou a chave BREVO_API_KEY. Gere uma chave nova em SMTP e API → Chaves de API, atualize a variável na Vercel e publique de novo.",
  sem_permissao: "A chave da API não tem permissão para enviar e-mails transacionais. Use uma chave de API v3 com acesso completo.",
  conta_inativa: "A conta de envio transacional (SMTP) da Brevo não está ativa ou foi suspensa. Confira os avisos no painel da Brevo.",
  remetente_invalido:
    "O remetente de EMAIL_FROM não está validado na Brevo. Em Remetentes, domínios e IPs → Remetentes, adicione o endereço e confirme pelo código enviado a ele.",
  destinatario_invalido: "A Brevo recusou o endereço de destino (formato inválido ou endereço bloqueado após devoluções).",
  sem_creditos: "Os créditos de envio acabaram (o plano gratuito da Brevo permite 300 e-mails por dia).",
  excesso_pedidos: "Muitos envios em pouco tempo: a Brevo pediu para aguardar.",
  indisponivel: "A Brevo respondeu com erro interno (instabilidade do provedor).",
  tempo_esgotado: "A Brevo demorou demais para responder.",
  rede: "Não foi possível conectar ao provedor de e-mail.",
  requisicao_invalida: "O provedor recusou o pedido de envio.",
  desconhecido: "Falha desconhecida no envio.",
};

/** Mensagem do provedor sem endereços de e-mail, em uma linha e curta. */
export function sanitizeProviderMessage(message: string): string {
  return message
    .replace(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[^\s@<>"'(),;:]+/g, "[e-mail]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}

function field(body: unknown, key: string): string {
  if (!body || typeof body !== "object") return "";
  const value = (body as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

/** Resposta de erro da Brevo: {"code": "...", "message": "..."}. */
export function classifyBrevoError(status: number, body: unknown): EmailFailure {
  const code = field(body, "code");
  const message = field(body, "message");
  const text = `${code} ${message}`.toLowerCase();
  const detail = sanitizeProviderMessage([code, message].filter(Boolean).join(": ")) || `HTTP ${status}`;
  const failure = (c: EmailFailureCode, retryable = false): EmailFailure => ({ code: c, status, retryable, detail, ...(code ? { providerCode: code } : {}) });

  // Bloqueio de IP desconhecido: "We have detected you are using an unrecognised IP address ...".
  if ((status === 401 || status === 403) && /unrecogni[sz]ed ip|ip address|authori[sz]ed_?ips|\bip\b.*(not|un)\s?(allowed|authori)/.test(text)) {
    return failure("ip_bloqueado");
  }
  if (status === 401) return failure("chave_invalida");
  if (status === 402 || code === "not_enough_credits" || /not enough credit|credits? (are|is) (exhausted|insufficient)/.test(text)) return failure("sem_creditos");
  if (status === 429) return failure("excesso_pedidos", true);
  if (status >= 500) return failure("indisponivel", true);
  if (status === 403) {
    if (/not (yet )?activated|suspended|deactivated|disabled|blocked account|account.*(blocked|under validation)/.test(text)) return failure("conta_inativa");
    return failure("sem_permissao");
  }
  if (status === 400 || status === 404 || status === 422) {
    if (/sender/.test(text)) return failure("remetente_invalido");
    if (/(invalid|not valid).*(email|recipient)|(email|recipient).*(invalid|not valid)|blacklist|blocklist|blocked contact/.test(text)) return failure("destinatario_invalido");
    return failure("requisicao_invalida");
  }
  return failure("desconhecido");
}

/** Resposta de erro da Resend: {"statusCode": 4xx, "name": "...", "message": "..."}. */
export function classifyResendError(status: number, body: unknown): EmailFailure {
  const name = field(body, "name");
  const message = field(body, "message");
  const text = `${name} ${message}`.toLowerCase();
  const detail = sanitizeProviderMessage([name, message].filter(Boolean).join(": ")) || `HTTP ${status}`;
  const failure = (c: EmailFailureCode, retryable = false): EmailFailure => ({ code: c, status, retryable, detail });
  if (status === 401) return failure("chave_invalida");
  if (status === 429) return failure(/quota/.test(text) ? "sem_creditos" : "excesso_pedidos", !/quota/.test(text));
  if (status >= 500) return failure("indisponivel", true);
  if (/from|domain|sender/.test(text)) return failure("remetente_invalido");
  if (status === 403) return failure("sem_permissao");
  if (status === 400 || status === 422) return failure("requisicao_invalida");
  return failure("desconhecido");
}

/**
 * Falha antes de qualquer resposta (conexão recusada, DNS, tempo esgotado). Tempo esgotado só é
 * repetido quando o envio leva chave de idempotência: sem ela, o provedor pode ter aceitado o
 * e-mail e só não respondeu a tempo, e a nova tentativa mandaria um segundo e-mail.
 */
export function classifyNetworkError(error: unknown, options: { idempotent?: boolean } = {}): EmailFailure {
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error);
  if (name === "TimeoutError" || name === "AbortError") return { code: "tempo_esgotado", status: null, retryable: Boolean(options.idempotent), detail: "Sem resposta em 8 s." };
  return { code: "rede", status: null, retryable: true, detail: sanitizeProviderMessage(message) || "Falha de conexão." };
}

/**
 * Na nova tentativa com a mesma chave de idempotência, a Brevo responde "duplicate_parameter" se
 * já tinha aceitado o primeiro pedido (documentação: chave válida por 30 minutos). Isso é sucesso.
 */
export function isDuplicateOfAcceptedSend(failure: EmailFailure): boolean {
  return failure.status === 400 && failure.providerCode === "duplicate_parameter";
}

/** Texto guardado no registro do envio (código + resumo). */
export function failureLogText(failure: EmailFailure): string {
  return `${failure.code}${failure.status ? ` (HTTP ${failure.status})` : ""}: ${failure.detail}`.slice(0, 300);
}
