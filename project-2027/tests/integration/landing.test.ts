import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { registerAction } from "@/app/(auth)/actions";
import { POST as landingPost } from "@/app/api/metricas/landing/route";
import { landingSummary } from "@/lib/admin/metrics";
import { db } from "@/lib/db";
import { landingDaily, users } from "@/lib/db/schema";
import { SOURCE_COOKIE } from "@/lib/landing/source";
import { expectRedirect, freshIp, signOut, signupForm } from "./helpers";
import { request } from "./request";

const BROWSER = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

function beacon(body: unknown, headers: Record<string, string> = {}, ip = "203.0.113.10") {
  return landingPost(
    new NextRequest("http://localhost/api/metricas/landing", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "user-agent": BROWSER, "sec-fetch-site": "same-origin", "x-forwarded-for": ip, ...headers },
    }),
  );
}

async function totals(source: string) {
  const [row] = await db
    .select({ views: sql<number>`coalesce(sum(${landingDaily.views}), 0)::int`, cta: sql<number>`coalesce(sum(${landingDaily.ctaClicks}), 0)::int` })
    .from(landingDaily)
    .where(eq(landingDaily.source, source));
  return row!;
}

describe("contagem anônima da página inicial", () => {
  it("soma visitas e cliques por origem; ignora robôs, outros sites e dados inválidos", async () => {
    const source = `campanha-${Date.now().toString(36)}`;
    expect((await beacon({ e: "visita", o: source })).status).toBe(204);
    await beacon({ e: "visita", o: source }, {}, "203.0.113.11");
    await beacon({ e: "cta", o: source });
    expect(await totals(source)).toEqual({ views: 2, cta: 1 });

    // Ignorados (a resposta é sempre 204, sem revelar o filtro).
    expect((await beacon({ e: "visita", o: source }, { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" })).status).toBe(204);
    await beacon({ e: "visita", o: source }, { "sec-fetch-site": "cross-site" });
    await beacon({ e: "outra-coisa", o: source });
    await beacon("não é json");
    await beacon({ e: "visita", o: source, extra: "x".repeat(300) });
    expect(await totals(source)).toEqual({ views: 2, cta: 1 });

    // Origem estranha vira "direto" (nunca grava texto livre).
    const before = await totals("direto");
    await beacon({ e: "visita", o: "https://evil.example/<script>" }, {}, "203.0.113.12");
    expect((await totals("direto")).views).toBe(before.views + 1);
  });

  it("limita abusos: no máximo 20 eventos por IP a cada 10 minutos", async () => {
    const source = `abuso-${Date.now().toString(36)}`;
    for (let i = 0; i < 25; i++) await beacon({ e: "visita", o: source }, {}, "198.51.100.77");
    expect((await totals(source)).views).toBe(20);
  });
});

describe("origem do cadastro", () => {
  it("o cadastro guarda só a categoria de origem e apaga o cookie", async () => {
    signOut();
    request.ip = freshIp();
    request.cookies.set(SOURCE_COOKIE, "instagram");
    const fd = signupForm({ email: `origem.${Date.now().toString(36)}@gmail.com` });
    await expectRedirect(registerAction(fd), "/onboarding");
    const [row] = await db.select({ source: users.signupSource }).from(users).where(eq(users.email, String(fd.get("email"))));
    expect(row!.source).toBe("instagram");
    expect(request.cookies.has(SOURCE_COOKIE)).toBe(false);
  });

  it("valor adulterado no cookie não é gravado", async () => {
    signOut();
    request.ip = freshIp();
    request.cookies.set(SOURCE_COOKIE, "<img src=x onerror=alert(1)>");
    const fd = signupForm({ email: `adulterado.${Date.now().toString(36)}@gmail.com` });
    await expectRedirect(registerAction(fd), "/onboarding");
    const [row] = await db.select({ source: users.signupSource }).from(users).where(eq(users.email, String(fd.get("email"))));
    expect(row!.source).toBeNull();
  });

  it("painel: visitas, cliques, cadastros reais e conversão por origem", async () => {
    const summary = await landingSummary(30);
    expect(summary.views).toBeGreaterThanOrEqual(3);
    expect(summary.ctaClicks).toBeGreaterThanOrEqual(1);
    const instagram = summary.sources.find((s) => s.source === "instagram");
    expect(instagram?.signups).toBeGreaterThanOrEqual(1);
    expect(instagram?.label).toBe("Instagram");
    expect(summary.conversion).toBeCloseTo(summary.signups / summary.views, 5);
  });
});
