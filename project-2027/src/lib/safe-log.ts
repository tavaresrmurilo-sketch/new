/**
 * Resumo seguro de erros para logs (Vercel) e para o registro de erros do painel: sem os valores
 * das consultas ao banco, e-mails, tokens nem links de profissionais. Erros do Drizzle trazem
 * "params: <valores>" na mensagem, e esses valores podem ser dados pessoais ou de saúde.
 */
export function safeErrorMessage(error: unknown): string {
  const err = error as { message?: unknown; code?: unknown; cause?: { message?: unknown; code?: unknown } } | null;
  const message = short(String(err && typeof err === "object" && "message" in err ? err.message : (error ?? "erro")).replace(/\nparams:[\s\S]*$/, "\nparams: [omitidos]"));
  const cause = err?.cause && typeof err.cause === "object" ? short(String(err.cause.message ?? "")) : "";
  const code = typeof err?.code === "string" ? err.code : typeof err?.cause?.code === "string" ? err.cause.code : "";
  return redactSensitive([message, cause && `causa: ${cause}`, code && `código: ${code}`].filter(Boolean).join(" | ")).slice(0, 500);
}

/**
 * O começo do texto, sem palavra pela metade. O banco repete na mensagem o valor recusado, que pode ter
 * 1 MB: procurar e-mails num texto desses travaria o servidor.
 */
function short(text: string, max = 2_000): string {
  return text.length <= max ? text : text.slice(0, max).replace(/\S*$/, "…");
}

/** Tira e-mails, tokens (hex/base64 longos) e o token do link do profissional de um texto. */
export function redactSensitive(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]")
    .replace(/\/instrutor\/[^/?\s"']+/g, "/instrutor/[token]")
    .replace(/[A-Za-z0-9_-]{32,}/g, (run) => (/\d/.test(run) && /[a-zA-Z]/.test(run) ? "[token]" : run));
}

/** Caminho de uma requisição sem a query e sem tokens. */
export function safePath(path: string | null | undefined): string | null {
  if (!path) return null;
  return redactSensitive(short(path.split("?")[0]!)).slice(0, 200);
}
