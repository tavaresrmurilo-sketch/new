import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import type { Pool } from "pg";
import { logSecurityEvent } from "@/lib/admin/audit";
import { checkAdmin } from "@/lib/admin/auth";
import { databaseCopyStream } from "@/lib/backup/db-file";
import { takeSlot } from "@/lib/auth/rate-limit";
import { currentKeyId } from "@/lib/data-crypto";
import { getDb } from "@/lib/db";
import { appVersion } from "@/lib/env";
import { logError } from "@/lib/errors";
import { sameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Baixa a cópia cifrada do banco (Administração › Cópias). Exige administrador com verificação feita
 * há poucos minutos; o arquivo só abre com a chave de dados, que não vai junto.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request, { strict: true })) return refuse(403, "Origem não permitida.");
  const check = await checkAdmin({ recente: true });
  if (!check.ok) {
    if (check.reason === "sem_sessao") return refuse(401, "Sessão expirada. Entre de novo.");
    if (check.reason === "sem_permissao") return refuse(404, "Não encontrado.");
    return refuse(403, "Confirme a sua identidade de novo para criar a cópia.");
  }
  const { admin } = check;
  if (!currentKeyId()) return refuse(503, "Cadastre a DATA_ENCRYPTION_KEY na Vercel antes de criar a cópia do banco.");
  if (!(await takeSlot(`copia-do-banco:${admin.id}`, 6, 60))) return refuse(429, "Muitas cópias na última hora. Aguarde e tente de novo.");

  const now = new Date();
  try {
    const pool = (getDb() as unknown as { $client: Pool }).$client;
    const copy = await databaseCopyStream(await pool.connect(), {
      app: appVersion(),
      now,
      // Registrada antes de o arquivo terminar: não existe cópia completa fora da auditoria.
      onDone: (r) => logSecurityEvent(admin, "criou_copia_do_banco", { registros: r.linhas, tabelas: Object.keys(r.tabelas).length, bytes: r.bytes, sha256: r.sha256 }),
    });
    copy.on("error", (error) => void logError("copia-do-banco", error));
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(now).replace(" ", "-").replace(":", "h");
    return new Response(Readable.toWeb(copy) as ReadableStream, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="project-2027-banco-${day}.p27"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    await logError("copia-do-banco", error);
    return refuse(500, "Não foi possível criar a cópia agora. Tente de novo em alguns minutos.");
  }
}
