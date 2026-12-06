import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { pushAvailable, removeSubscription, saveSubscription } from "@/lib/push";
import { isPushServiceEndpoint } from "@/lib/push-endpoints";

export const dynamic = "force-dynamic";

const subscriptionSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushServiceEndpoint, { error: "Serviço de notificações não reconhecido." }),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

/** Só aceita chamadas do próprio site (o cookie de sessão já é SameSite=Lax). */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host || new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  if (!pushAvailable()) return NextResponse.json({ error: "Notificações não configuradas no servidor." }, { status: 503 });
  const body = (await request.json().catch(() => null)) as { subscription?: unknown; previousEndpoint?: unknown } | null;
  const parsed = subscriptionSchema.safeParse(body?.subscription);
  if (!parsed.success) {
    const endpointIssue = parsed.error.issues.some((issue) => issue.path[0] === "endpoint");
    return NextResponse.json({ error: endpointIssue ? "Serviço de notificações não reconhecido." : "Inscrição inválida." }, { status: 400 });
  }
  const previous = typeof body?.previousEndpoint === "string" ? body.previousEndpoint : null;
  await saveSubscription(session.user.id, parsed.data, request.headers.get("user-agent"), previous);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return NextResponse.json({ error: "Informe o endpoint." }, { status: 400 });
  await removeSubscription(session.user.id, body.endpoint);
  return NextResponse.json({ ok: true });
}
