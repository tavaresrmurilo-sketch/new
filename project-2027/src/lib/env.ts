import "server-only";
import { PAID_ONLY_MODELS } from "@/lib/ai/quota-math";
import { APP_NAME, FORMER_NAME } from "@/lib/brand";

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

/**
 * Endereço anterior, que segue funcionando por inteiro depois de uma troca de domínio. Vazio enquanto houver um
 * só endereço. Ver docs/dominio-e-continuidade.md.
 */
export function formerAppUrl(): string | undefined {
  const url = read("APP_URL_ANTERIOR")?.replace(/\/$/, "");
  return url && URL.canParse(url) && url !== appUrl() ? url : undefined;
}

/**
 * O endereço por onde o pedido chegou, se for um dos nossos; senão, o oficial. Quem faz o pedido controla o
 * cabeçalho Host: aqui ele só escolhe entre os dois endereços configurados, nunca cria um.
 */
export function requestAppUrl(host: string | null | undefined): string | undefined {
  const former = formerAppUrl();
  return former && host && new URL(former).host === host.toLowerCase() ? former : appUrl();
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

/** Quem é o controlador dos dados (nome ou razão social e documento, opcional; exibido na Política de Privacidade). */
export function privacyController(): string | undefined {
  return read("PRIVACY_CONTROLLER");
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
  // Aspas coladas junto com o valor ("NEXVITA <email>") são ignoradas.
  const from = unquote(raw);
  // Aceita "Nome <email@dominio>" ou só o e-mail.
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  const fromEmail = (match ? match[2]! : from).trim();
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(fromEmail)) return null;
  const configured = unquote(match?.[1] || read("EMAIL_FROM_NAME") || APP_NAME) || APP_NAME;
  // A variável pode ter ficado com o nome anterior: o remetente acompanha a marca sem mexer na configuração.
  const fromName = configured.toUpperCase() === FORMER_NAME ? APP_NAME : configured;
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

function planLimit(name: string, fallback: number): number {
  const n = Number(read(name));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Espaço do plano do banco, em bytes (DATABASE_STORAGE_MB; padrão: 1 GB, do plano gratuito da Neon). */
export function databaseStorageBytes(): number {
  return planLimit("DATABASE_STORAGE_MB", 1_024) * 1024 * 1024;
}

/** Dados que o banco pode enviar por mês, em bytes (DATABASE_TRANSFER_GB; padrão: 5 GB, do plano gratuito da Neon). */
export function databaseTransferBytes(): number {
  return planLimit("DATABASE_TRANSFER_GB", 5) * 1024 ** 3;
}

/**
 * O que a hospedagem inclui a cada 30 dias (padrão: plano gratuito da Vercel). A cota é da conta inteira: se outros
 * projetos dela gastam bastante, diminua aqui a parte deste app.
 */
export function hostingLimits(): { calls: number; cpuHours: number; memoryGbHours: number } {
  return { calls: planLimit("HOSTING_CALLS", 1_000_000), cpuHours: planLimit("HOSTING_CPU_HOURS", 4), memoryGbHours: planLimit("HOSTING_MEMORY_GB_HOURS", 360) };
}

/** Horas de processamento por mês do plano do banco (DATABASE_COMPUTE_HOURS; padrão: 100 CU-horas do plano gratuito da Neon). */
export function databaseComputeHours(): number {
  return planLimit("DATABASE_COMPUTE_HOURS", 100);
}

/**
 * Preservação de registros (RETENTION_HOLD_UNTIL=AAAA-MM-DD): até o fim desse dia (UTC), a limpeza diária não apaga
 * os registros de operação. Serve para apurar um incidente. Um valor fora do formato também preserva.
 */
export function recordsOnHold(now = new Date()): boolean {
  const until = read("RETENTION_HOLD_UNTIL");
  if (!until) return false;
  return !/^\d{4}-\d{2}-\d{2}$/.test(until) || now.toISOString().slice(0, 10) <= until;
}

/** Segredo que libera a leitura da caixa de saída de testes (só e-mails para domínios de teste). */
export function e2eOutboxSecret(): string | undefined {
  const value = read("E2E_OUTBOX_SECRET");
  return value && value.length >= 24 ? value : undefined;
}

export type AiProviderName = "anthropic" | "openai" | "cloudflare";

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

/** Modelo padrão na Cloudflare Workers AI: cabe na cota gratuita diária (ver lib/ai/quota.ts). */
export const CLOUDFLARE_DEFAULT_MODEL = "@cf/google/gemma-4-26b-a4b-it";

const CLOUDFLARE_ACCOUNT = /^[0-9a-f]{32}$/i;
const PAID_ONLY_CLOUDFLARE = (model: string) => PAID_ONLY_MODELS.has(model);
const CLOUDFLARE_MODEL = /^@cf\/[\w.-]+\/[\w.-]+$/;

/**
 * Situação das variáveis da Cloudflare, sem os valores (para o painel administrativo): o token e
 * o ID da conta ficam só no servidor e nunca são exibidos nem enviados ao navegador.
 */
export function cloudflareSetup(): { tokenSet: boolean; accountSet: boolean; accountValid: boolean; model: string; modelValid: boolean } {
  const account = read("CLOUDFLARE_ACCOUNT_ID");
  const model = read("CLOUDFLARE_AI_MODEL") ?? CLOUDFLARE_DEFAULT_MODEL;
  return {
    tokenSet: Boolean(read("CLOUDFLARE_API_TOKEN")),
    accountSet: Boolean(account),
    accountValid: Boolean(account && CLOUDFLARE_ACCOUNT.test(unquote(account))),
    model,
    // Modelos que exigem cobrança ficam de fora: a IA precisa caber na cota gratuita.
    modelValid: CLOUDFLARE_MODEL.test(model) && !PAID_ONLY_CLOUDFLARE(model),
  };
}

/** Token e conta da Cloudflare, só para chamadas feitas no servidor (nunca exibir nem devolver). */
export function cloudflareCredentials(): { token: string; accountId: string } | null {
  const token = read("CLOUDFLARE_API_TOKEN");
  const account = read("CLOUDFLARE_ACCOUNT_ID");
  if (!token || !account || !CLOUDFLARE_ACCOUNT.test(unquote(account))) return null;
  return { token: unquote(token), accountId: unquote(account).toLowerCase() };
}

/** Cloudflare Workers AI pelo endpoint compatível com "chat/completions" (CLOUDFLARE_API_TOKEN e CLOUDFLARE_ACCOUNT_ID). */
function cloudflareAiConfig(): AiConfig | null {
  const token = read("CLOUDFLARE_API_TOKEN");
  const account = read("CLOUDFLARE_ACCOUNT_ID");
  const setup = cloudflareSetup();
  if (!token || !account || !setup.accountValid || !setup.modelValid) return null;
  return {
    provider: "cloudflare",
    apiKey: unquote(token),
    model: setup.model,
    baseUrl: `https://api.cloudflare.com/client/v4/accounts/${unquote(account).toLowerCase()}/ai/v1`,
    effort: "low",
  };
}

/** Teto diário de neurônios da Cloudflare para o app inteiro: padrão 7.500, nunca acima de 9.500 (a cota gratuita é 10.000). */
export const AI_GLOBAL_NEURON_CEILING = 9_500;
export function aiDailyNeuronLimit(): number {
  const n = Number(read("AI_DAILY_NEURONS"));
  return Number.isInteger(n) && n > 0 ? Math.min(n, AI_GLOBAL_NEURON_CEILING) : 7_500;
}

/** Teto diário de neurônios por pessoa (padrão 750; nunca acima do teto do app). */
export function aiUserDailyNeuronLimit(): number {
  const n = Number(read("AI_DAILY_NEURONS_PER_USER"));
  return Math.min(Number.isInteger(n) && n > 0 ? n : 750, aiDailyNeuronLimit());
}

/**
 * Configuração da IA ou null quando nenhuma chave foi definida (o app usa o motor local).
 * AI_PROVIDER=cloudflare usa a Cloudflare Workers AI; sem chave para o provedor indicado em
 * AI_PROVIDER, vale a Cloudflare quando CLOUDFLARE_API_TOKEN e CLOUDFLARE_ACCOUNT_ID existem.
 * Estar configurada não libera a IA para o público: isso depende da chave "ia_externa" do painel.
 */
export function aiConfig(): AiConfig | null {
  const provider = (read("AI_PROVIDER") ?? "anthropic").toLowerCase();
  if (provider === "cloudflare") return cloudflareAiConfig();
  return keyedAiConfig(provider) ?? cloudflareAiConfig();
}

function keyedAiConfig(provider: string): AiConfig | null {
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

/** Versão do app que as pessoas veem; acompanha a do package.json (conferido nos testes). */
export const RELEASE = "1.3";

/** Versão publicada (7 primeiros caracteres do commit na Vercel; "local" fora dela). */
export function appVersion(): string {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  return sha ? sha.slice(0, 7) : "local";
}
