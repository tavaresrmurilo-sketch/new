import "server-only";
import { and, count, gte, ne } from "drizzle-orm";
import { anonymize } from "@/lib/auth/rate-limit";
import { db } from "@/lib/db";
import { emailLog } from "@/lib/db/schema";
import { emailConfig, emailDailyLimit, type EmailConfig } from "@/lib/env";
import { recordApiUsage } from "@/lib/usage";

export type EmailKind = "verificacao" | "conta_existente" | "nova_senha" | "senha_alterada" | "responsavel" | "comunicado";

export type EmailMessage = {
  kind: EmailKind;
  to: string;
  subject: string;
  html: string;
  text: string;
};

export type SendResult = { ok: true } | { ok: false; reason: "not_configured" | "daily_limit" | "provider_error" };

/** O app só oferece recursos que dependem de e-mail quando um provedor está configurado. */
export function emailAvailable(): boolean {
  return emailConfig() !== null;
}

/**
 * Domínios reservados para testes (RFC 2606/6761): nunca recebem e-mail de verdade. Mensagens
 * para eles ficam guardadas no banco (caixa de saída de testes) em vez de gastar a cota do provedor.
 */
export function isTestRecipient(email: string): boolean {
  const domain = email.toLowerCase().split("@")[1] ?? "";
  return /^(example\.(com|org|net)|.+\.(test|example|invalid))$/.test(domain);
}

async function sentToday(): Promise<number> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const [row] = await db
    .select({ n: count() })
    .from(emailLog)
    .where(and(gte(emailLog.createdAt, start), ne(emailLog.provider, "teste")));
  return row?.n ?? 0;
}

async function deliver(cfg: EmailConfig, msg: EmailMessage): Promise<void> {
  const signal = AbortSignal.timeout(10_000);
  if (cfg.provider === "brevo") {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": cfg.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: cfg.fromName, email: cfg.fromEmail },
        to: [{ email: msg.to }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
        tags: [msg.kind],
      }),
      signal,
    });
    if (!res.ok) throw new Error(`brevo_${res.status}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: `${cfg.fromName} <${cfg.fromEmail}>`,
      to: [msg.to],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      tags: [{ name: "tipo", value: msg.kind }],
    }),
    signal,
  });
  if (!res.ok) throw new Error(`resend_${res.status}`);
}

/** Envia (ou, para domínios de teste, guarda) um e-mail transacional. Nunca lança erro. */
export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  const cfg = emailConfig();
  if (!cfg) return { ok: false, reason: "not_configured" };
  const to = msg.to.trim().toLowerCase();
  const toHash = anonymize(`email:${to}`);

  if (isTestRecipient(to)) {
    await db.insert(emailLog).values({
      kind: msg.kind,
      toHash,
      provider: "teste",
      status: "guardado",
      testTo: to,
      testBody: JSON.stringify({ subject: msg.subject, text: msg.text }),
    });
    return { ok: true };
  }

  if ((await sentToday()) >= emailDailyLimit()) {
    await db.insert(emailLog).values({ kind: msg.kind, toHash, provider: cfg.provider, status: "limite" });
    console.warn("[email] limite diário atingido");
    return { ok: false, reason: "daily_limit" };
  }

  try {
    await deliver(cfg, { ...msg, to });
    await db.insert(emailLog).values({ kind: msg.kind, toHash, provider: cfg.provider, status: "enviado" });
    await recordApiUsage("email", "enviados");
    return { ok: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 120) : "erro";
    await db.insert(emailLog).values({ kind: msg.kind, toHash, provider: cfg.provider, status: "erro", error: reason });
    await recordApiUsage("email", "erros");
    console.error("[email] falha no envio", reason);
    return { ok: false, reason: "provider_error" };
  }
}
