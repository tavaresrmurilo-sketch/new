import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { anonymizeIp } from "@/lib/auth/rate-limit";
import { recordLandingEvent } from "@/lib/landing/metrics";
import { normalizeSource } from "@/lib/landing/source";

/**
 * Contagem anônima da página inicial: visitas e cliques em "Criar conta", por origem (categoria).
 * Nada identifica quem visitou: só se grava a soma do dia por origem, e o IP só serve, em memória e
 * embaralhado, para limitar abusos. A resposta é sempre 204, inclusive quando o evento é ignorado.
 */
const Body = z.object({ e: z.enum(["visita", "cta"]), o: z.string().max(40) });
const BOTS = /bot\b|bot\/|crawler|spider|slurp|facebookexternalhit|whatsapp\/|telegrambot|headlesschrome|lighthouse|python-requests|curl\/|wget\//i;
const WINDOW_MS = 10 * 60_000;
const LIMIT = 20;
const hits = new Map<string, { n: number; until: number }>();

function limited(key: string, now: number): boolean {
  if (hits.size > 5_000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  const entry = hits.get(key);
  if (!entry || entry.until < now) {
    hits.set(key, { n: 1, until: now + WINDOW_MS });
    return false;
  }
  entry.n += 1;
  return entry.n > LIMIT;
}

const done = () => new NextResponse(null, { status: 204 });

export async function POST(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return done();
  if (BOTS.test(request.headers.get("user-agent") ?? "")) return done();
  const raw = await request.text();
  if (raw.length > 200) return done();
  let parsed: z.infer<typeof Body>;
  try {
    const result = Body.safeParse(JSON.parse(raw));
    if (!result.success) return done();
    parsed = result.data;
  } catch {
    return done();
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  if (limited(anonymizeIp(ip), Date.now())) return done();
  await recordLandingEvent(parsed.e, normalizeSource(parsed.o) ?? "direto");
  return done();
}
