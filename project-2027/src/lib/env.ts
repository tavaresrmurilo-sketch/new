import "server-only";

/**
 * Leitura centralizada das variáveis de ambiente do servidor.
 * Nada aqui é enviado ao navegador. Funções (e não constantes) para que o build
 * não falhe quando uma integração opcional não estiver configurada.
 */

function read(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

export function requireEnv(name: string): string {
  const value = read(name);
  if (!value) {
    throw new Error(`Variável de ambiente ${name} não configurada. Veja project-2027/README.md.`);
  }
  return value;
}

export function databaseUrl(): string {
  return requireEnv("DATABASE_URL");
}

/** Segredo do app (mínimo 32 caracteres): cifra tokens do Google e assina valores internos. */
export function appSecret(): string {
  const value = read("APP_SECRET");
  if (value && value.length >= 32) return value;
  if (process.env.NODE_ENV !== "production") {
    // Apenas em desenvolvimento/teste: evita exigir configuração para rodar localmente.
    return "dev-only-secret-change-me-dev-only-secret-change-me";
  }
  throw new Error("APP_SECRET ausente ou com menos de 32 caracteres. Gere com: npm run secret");
}

export function appUrl(): string | undefined {
  const explicit = read("APP_URL") ?? read("NEXT_PUBLIC_APP_URL");
  if (explicit) return explicit.replace(/\/$/, "");
  const vercel = read("VERCEL_PROJECT_PRODUCTION_URL");
  if (vercel) return `https://${vercel}`;
  return undefined;
}

export function signupCode(): string | undefined {
  return read("SIGNUP_CODE");
}

/**
 * Modo de cadastro: "aberto" (padrão, qualquer pessoa cria conta), "convite" (exige SIGNUP_CODE)
 * ou "fechado" (nenhuma conta nova). Aceita também open/code/closed.
 */
export function signupMode(): "open" | "code" | "closed" {
  const mode = (read("SIGNUP_MODE") ?? "aberto").toLowerCase();
  if (mode === "convite" || mode === "code") return "code";
  if (mode === "fechado" || mode === "closed") return "closed";
  return "open";
}

/** Máximo de contas novas por hora em todo o app (SIGNUP_HOURLY_LIMIT, padrão 200). */
export function signupHourlyLimit(): number {
  const n = Number(read("SIGNUP_HOURLY_LIMIT"));
  return Number.isInteger(n) && n > 0 ? Math.min(n, 100_000) : 200;
}

/** AI_PAID_TIER=true indica que a chave de IA usa um plano pago (muda o aviso de privacidade). */
export function aiPaidTier(): boolean {
  return ["1", "true", "sim", "yes"].includes((read("AI_PAID_TIER") ?? "").toLowerCase());
}

/** Contato do responsável pelo tratamento de dados (opcional; exibido na Política de Privacidade). */
export function privacyContact(): string | undefined {
  return read("PRIVACY_CONTACT");
}

export type EmailProviderName = "brevo" | "resend";

export type EmailConfig = {
  provider: EmailProviderName;
  apiKey: string;
  fromEmail: string;
  fromName: string;
};

/**
 * Envio de e-mails (confirmação de conta, nova senha, autorização do responsável). Opcional:
 * sem configuração, o app funciona sem esses recursos e avisa isso nas telas. Brevo tem plano
 * gratuito com remetente verificado (sem domínio próprio); Resend exige domínio verificado.
 */
export function emailConfig(): EmailConfig | null {
  const explicit = read("EMAIL_PROVIDER")?.toLowerCase();
  const brevoKey = read("BREVO_API_KEY");
  const resendKey = read("RESEND_API_KEY");
  const provider: EmailProviderName | null =
    explicit === "brevo" || explicit === "resend" ? explicit : brevoKey ? "brevo" : resendKey ? "resend" : null;
  if (!provider) return null;
  const rawKey = provider === "brevo" ? brevoKey : resendKey;
  const apiKey = rawKey ? unquote(rawKey) : undefined;
  const fromVariable = emailFromVariable();
  const raw = fromVariable ? read(fromVariable) : undefined;
  if (!apiKey || !raw) return null;
  // Aspas coladas junto com o valor ("PROJECT 2027 <email>") são ignoradas.
  const from = unquote(raw);
  // Aceita "Nome <email@dominio>" ou só o e-mail.
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  const fromEmail = (match ? match[2]! : from).trim();
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(fromEmail)) return null;
  const fromName = unquote(match?.[1] || read("EMAIL_FROM_NAME") || "PROJECT 2027") || "PROJECT 2027";
  return { provider, apiKey, fromEmail, fromName };
}

function unquote(value: string): string {
  return value.trim().replace(/^(["'])(.*)\1$/s, "$2").trim();
}

/**
 * Variável com o remetente: EMAIL_FROM; aceita também EMAIL_FORM (erro de digitação comum ao
 * cadastrar na Vercel, onde variáveis "sensíveis" não podem ser renomeadas). O painel avisa.
 */
export function emailFromVariable(): "EMAIL_FROM" | "EMAIL_FORM" | null {
  if (read("EMAIL_FROM")) return "EMAIL_FROM";
  if (read("EMAIL_FORM")) return "EMAIL_FORM";
  return null;
}

/**
 * Tipo da chave da Brevo pelo prefixo (o valor nunca é mostrado): a chave de API começa com
 * "xkeysib-"; a chave SMTP ("xsmtpsib-") não funciona na API de envio.
 */
export function brevoKeyKind(): "api" | "smtp" | "outra" | null {
  const key = read("BREVO_API_KEY");
  if (!key) return null;
  const clean = unquote(key);
  if (clean.startsWith("xkeysib-")) return "api";
  if (clean.startsWith("xsmtpsib-")) return "smtp";
  return "outra";
}

/** Teto diário de e-mails (o plano gratuito da Brevo permite 300 por dia). */
export function emailDailyLimit(): number {
  const n = Number(read("EMAIL_DAILY_LIMIT"));
  return Number.isInteger(n) && n > 0 ? Math.min(n, 100_000) : 250;
}

/** Segredo que libera a leitura da caixa de saída de testes (só e-mails para domínios de teste). */
export function e2eOutboxSecret(): string | undefined {
  const value = read("E2E_OUTBOX_SECRET");
  return value && value.length >= 24 ? value : undefined;
}

export type AiProviderName = "anthropic" | "openai";

export type AiConfig = {
  provider: AiProviderName;
  apiKey: string;
  model: string;
  baseUrl?: string;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
  /** Só no modo compatível com OpenAI: modelo reserva quando o principal está sobrecarregado. */
  fallbackModel?: string;
  /** Só no modo compatível com OpenAI: valor de "reasoning_effort" (ex.: low), se definido. */
  reasoningEffort?: string;
};

/** Configuração da IA ou null quando nenhuma chave foi definida (o app usa o motor local). */
export function aiConfig(): AiConfig | null {
  const provider = (read("AI_PROVIDER") ?? "anthropic").toLowerCase();
  if (provider === "openai") {
    const apiKey = read("AI_API_KEY") ?? read("OPENAI_API_KEY");
    const model = read("AI_MODEL");
    if (!apiKey || !model) return null;
    return {
      provider: "openai",
      apiKey,
      model,
      baseUrl: (read("AI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, ""),
      effort: "low",
      fallbackModel: read("AI_FALLBACK_MODEL"),
      reasoningEffort: read("AI_REASONING_EFFORT")?.toLowerCase(),
    };
  }
  const apiKey = read("AI_API_KEY") ?? read("ANTHROPIC_API_KEY");
  if (!apiKey) return null;
  const effort = read("AI_EFFORT");
  return {
    provider: "anthropic",
    apiKey,
    model: read("AI_MODEL") ?? "claude-opus-5-5",
    baseUrl: read("AI_BASE_URL"),
    effort:
      effort === "medium" || effort === "high" || effort === "xhigh" || effort === "max" || effort === "low"
        ? effort
        : "low",
  };
}

export function vapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = read("VAPID_PUBLIC_KEY") ?? read("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
  const privateKey = read("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) return null;
  // O "subject" identifica quem envia para os serviços de push (URL https ou mailto:).
  return { publicKey, privateKey, subject: read("VAPID_SUBJECT") ?? appUrl() ?? "https://project-2027-app.vercel.app" };
}

export function cronSecret(): string | undefined {
  return read("CRON_SECRET");
}

export function googleConfig(): { clientId: string; clientSecret: string } | null {
  const id = read("GOOGLE_CLIENT_ID");
  const secret = read("GOOGLE_CLIENT_SECRET");
  if (!id || !secret) return null;
  // Aspas coladas junto com o valor ao cadastrar na Vercel são ignoradas.
  const clientId = unquote(id);
  const clientSecret = unquote(secret);
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/** Versão publicada (7 primeiros caracteres do commit na Vercel; "local" fora dela). */
export function appVersion(): string {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  return sha ? sha.slice(0, 7) : "local";
}
