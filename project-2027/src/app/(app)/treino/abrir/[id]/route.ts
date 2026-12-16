import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { workoutPlans, workoutSessions } from "@/lib/db/schema";
import { isUuid } from "@/lib/validation";

/**
 * Destino do lembrete de academia: abre o treino da ficha do dia. Com um treino dessa ficha em
 * andamento, volta para ele; senão, abre a ficha com o botão de iniciar em destaque (o treino só
 * começa quando a pessoa tocar em "Iniciar", para o cronômetro não começar antes da hora).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = request.nextUrl.clone();
  url.search = "";
  const session = await getSession();
  if (!session) {
    url.pathname = "/entrar";
    url.searchParams.set("next", `/treino/abrir/${id}`);
    return NextResponse.redirect(url);
  }
  if (!isUuid(id)) {
    url.pathname = "/treino";
    return NextResponse.redirect(url);
  }
  const [plan] = await db
    .select({ id: workoutPlans.id })
    .from(workoutPlans)
    .where(and(eq(workoutPlans.id, id), eq(workoutPlans.userId, session.user.id)))
    .limit(1);
  if (!plan) {
    url.pathname = "/treino";
    return NextResponse.redirect(url);
  }
  const [active] = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, session.user.id), eq(workoutSessions.status, "em_andamento"), eq(workoutSessions.planId, plan.id)))
    .limit(1);
  if (active) {
    url.pathname = `/treino/sessao/${active.id}`;
    return NextResponse.redirect(url);
  }
  url.pathname = `/treino/fichas/${plan.id}`;
  url.searchParams.set("lembrete", "1");
  return NextResponse.redirect(url);
}
