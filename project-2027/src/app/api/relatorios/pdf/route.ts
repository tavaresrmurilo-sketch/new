import { NextResponse, type NextRequest } from "next/server";
import { trackFeature } from "@/lib/activity";
import { takeSlot } from "@/lib/auth/rate-limit";
import { getSession } from "@/lib/auth/session";
import { getPeriodReport } from "@/lib/data/reports";
import { db } from "@/lib/db";
import { profiles, users } from "@/lib/db/schema";
import { zonedNow } from "@/lib/dates";
import { ageGroupOf, ageOn, sleepRange } from "@/lib/profile-options";
import { monthPeriod, weekPeriod } from "@/lib/reports";
import { renderReportPdf } from "@/lib/reports-pdf";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Relatório em PDF da própria pessoa (semana ou mês). Só com sessão; o arquivo é montado na hora
 * e não fica guardado em lugar nenhum.
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Entre na sua conta para baixar o relatório." }, { status: 401 });
  if (!(await takeSlot(`pdf:${session.user.id}`, 30, 60))) return NextResponse.json({ error: "Muitos relatórios seguidos. Aguarde alguns minutos." }, { status: 429 });
  const [row] = await db.select({ profile: profiles, birthDate: users.birthDate }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).where(eq(profiles.userId, session.user.id)).limit(1);
  if (!row) return NextResponse.json({ error: "Conclua a configuração inicial primeiro." }, { status: 409 });
  const { profile } = row;
  const now = zonedNow(profile.timezone);
  const sleep = sleepRange(ageGroupOf(ageOn(row.birthDate, now.date)));
  const sp = request.nextUrl.searchParams;
  const period = sp.get("periodo") === "mes" ? monthPeriod(sp.get("mes"), now.date) : weekPeriod(sp.get("semana") ?? now.date, now.date);
  const report = await getPeriodReport(session.user.id, profile, period, sleep);
  const generatedAt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: profile.timezone }).format(new Date());
  const pdf = await renderReportPdf(report, { firstName: session.user.name.split(" ")[0] ?? session.user.name, hydrationGoalMl: profile.hydrationGoalMl, sleep }, generatedAt);
  await trackFeature(session.user.id, "relatorio_pdf");
  const file = `project-2027-relatorio-${period.kind === "mes" ? period.start.slice(0, 7) : period.start}.pdf`;
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
