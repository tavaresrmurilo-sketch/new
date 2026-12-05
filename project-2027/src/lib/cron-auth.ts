import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cronSecret } from "@/lib/env";

/**
 * Confere o cabeçalho Authorization: Bearer <CRON_SECRET> (a Vercel envia automaticamente
 * nos crons configurados; no agendador externo, cadastre o mesmo cabeçalho).
 */
export function cronAuthorized(request: Request): "ok" | "missing_secret" | "denied" {
  const secret = cronSecret();
  if (!secret) return "missing_secret";
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(secret).digest();
  return given && timingSafeEqual(a, b) ? "ok" : "denied";
}
