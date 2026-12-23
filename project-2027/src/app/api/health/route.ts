import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** O endereço é público: a resposta vale por alguns segundos, para visitas em massa não virarem consultas ao banco. */
const VALID_MS = { ok: 30_000, falha: 5_000 };
let last: { until: number; ok: Promise<boolean> } | null = null;

async function checkDatabase(): Promise<boolean> {
  const ok = await db.execute(sql`select 1`).then(
    () => true,
    () => false,
  );
  if (last) last.until = Date.now() + (ok ? VALID_MS.ok : VALID_MS.falha);
  return ok;
}

/** Verificação simples de funcionamento (app + banco), útil para monitoramento. */
export async function GET() {
  // Pedidos simultâneos esperam a mesma consulta.
  if (!last || last.until < Date.now()) last = { until: Date.now() + VALID_MS.ok, ok: checkDatabase() };
  const ok = await last.ok;
  return NextResponse.json({ ok, database: ok ? "ok" : "indisponível" }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
