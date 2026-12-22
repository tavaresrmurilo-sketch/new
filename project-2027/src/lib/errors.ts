import "server-only";
import { db } from "@/lib/db";
import { errorLog } from "@/lib/db/schema";
import { safeErrorMessage, safePath } from "@/lib/safe-log";

// Teto por instância para um erro em loop não lotar a tabela.
let windowStart = 0;
let windowCount = 0;

/** Guarda um erro do servidor para o painel (sem dados pessoais: só mensagem, código e caminho). */
export async function logError(source: string, error: unknown, path?: string | null): Promise<void> {
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    windowCount = 0;
  }
  if (++windowCount > 30) return;
  const err = error as { digest?: unknown } | null;
  const message = safeErrorMessage(error);
  try {
    await db.insert(errorLog).values({
      source: source.slice(0, 60),
      message,
      digest: typeof err?.digest === "string" ? err.digest.slice(0, 120) : null,
      path: safePath(path),
    });
  } catch {
    // Sem banco não há onde registrar; o erro já aparece nos logs da Vercel.
  }
}
