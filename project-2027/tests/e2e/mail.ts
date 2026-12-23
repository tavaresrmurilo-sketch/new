import type { APIRequestContext } from "@playwright/test";
import { E2E } from "./env";

/**
 * Lê a caixa de saída de testes do servidor (só e-mails para example.com, com o segredo
 * E2E_OUTBOX_SECRET) e devolve o link mais recente que contém `path`.
 */
export async function linkFromInbox(request: APIRequestContext, to: string, path: string, timeoutMs = 20_000): Promise<string> {
  if (!E2E.outboxSecret) throw new Error("Defina E2E_OUTBOX_SECRET para ler os e-mails de teste do servidor.");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await request.get(`/api/test/outbox?to=${encodeURIComponent(to)}`, { headers: { authorization: `Bearer ${E2E.outboxSecret}` } });
    if (res.ok()) {
      const { emails } = (await res.json()) as { emails: Array<{ text?: string }> };
      for (const email of emails) {
        const match = new RegExp(`https?://[^\\s]+${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\?token=[A-Za-z0-9_-]+`).exec(email.text ?? "");
        if (match) return new URL(match[0]).pathname + new URL(match[0]).search;
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Nenhum e-mail com ${path} para ${to}`);
}

/**
 * Código (6 dígitos) do e-mail mais recente enviado a `to` na caixa de saída de testes. `subject`
 * escolhe o tipo de código (o de entrar na conta e o de confirmar uma mudança são e-mails diferentes).
 */
export async function codeFromInbox(request: APIRequestContext, to: string, timeoutMs = 20_000, notThis?: string, subject?: RegExp): Promise<string> {
  if (!E2E.outboxSecret) throw new Error("Defina E2E_OUTBOX_SECRET para ler os e-mails de teste do servidor.");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await request.get(`/api/test/outbox?to=${encodeURIComponent(to)}`, { headers: { authorization: `Bearer ${E2E.outboxSecret}` } });
    if (res.ok()) {
      const { emails } = (await res.json()) as { emails: Array<{ subject?: string; text?: string }> };
      for (const email of emails) {
        if (subject && !subject.test(email.subject ?? "")) continue;
        const code = /Código: (\d{6})/.exec(email.text ?? "")?.[1];
        if (code && code !== notThis) return code;
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Nenhum código de acesso para ${to}`);
}
