import "server-only";
import { db } from "@/lib/db";
import { errorLog } from "@/lib/db/schema";
import { safeErrorMessage, safePath } from "@/lib/safe-log";

// Tetos por instância: um erro em loop (ou alguém provocando erros de propósito) não lota a tabela.
const WINDOWS = [
  { ms: 60_000, max: 30, start: 0, count: 0 },
  { ms: 24 * 3_600_000, max: 1_000, start: 0, count: 0 },
];

function roomToLog(now: number): boolean {
  for (const w of WINDOWS) {
    if (now - w.start > w.ms) Object.assign(w, { start: now, count: 0 });
    if (w.count >= w.max) return false;
  }
  for (const w of WINDOWS) w.count++;
  return true;
}

/** Guarda um erro do servidor para o painel (sem dados pessoais: só mensagem, código e caminho). */
export async function logError(source: string, error: unknown, path?: string | null): Promise<void> {
  if (!roomToLog(Date.now())) return;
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
