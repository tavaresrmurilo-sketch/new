import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as visitaLeve } from "@/app/api/cron/telas/route";
import { wakeScreens } from "@/lib/warm-up";

const calls: { url: string; headers: Record<string, string>; redirect?: string }[] = [];
let answer: () => Response = () => new Response(null, { status: 307, headers: { location: "/entrar" } });

beforeEach(() => {
  calls.length = 0;
  answer = () => new Response(null, { status: 307, headers: { location: "/entrar" } });
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("APP_URL", "https://app.test/");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, redirect: init.redirect });
    return answer();
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("servidor das telas acordado pela visita do agendador", () => {
  it("abre só a tela de entrar, sem sessão nem segredo (não consulta o banco) e sem seguir desvio", async () => {
    expect(await wakeScreens()).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://app.test/entrar");
    expect(calls[0]!.redirect).toBe("manual");
    expect(Object.keys(calls[0]!.headers)).toEqual(["user-agent"]);
  });

  it("a visita dos lembretes não liga o servidor das telas: a cada 15 minutos, isso dobraria o gasto de processador", () => {
    const rota = readFileSync(join(process.cwd(), "src/app/api/cron/reminders/route.ts"), "utf8");
    expect(rota).toContain("runReminders()");
    expect(rota).not.toMatch(/warm-up|wakeScreens|fetch\(/);
  });

  it("falha, erro da hospedagem ou app fora da Vercel: nada quebra", async () => {
    answer = () => new Response("não", { status: 503 });
    expect(await wakeScreens()).toBe(false);
    answer = () => {
      throw new Error("sem rede");
    };
    expect(await wakeScreens()).toBe(false);
    vi.stubEnv("VERCEL", "");
    calls.length = 0;
    expect(await wakeScreens()).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("a rota da visita leve exige o segredo do agendador", async () => {
    vi.stubEnv("CRON_SECRET", "segredo-do-agendador-para-teste-0123456789");
    expect((await visitaLeve(new Request("https://app.test/api/cron/telas"))).status).toBe(401);
    expect(calls).toHaveLength(0);
    const ok = await visitaLeve(new Request("https://app.test/api/cron/telas", { headers: { authorization: "Bearer segredo-do-agendador-para-teste-0123456789" } }));
    expect(await ok.json()).toEqual({ ok: true, telas: true });
  });
});

it("nenhuma tela ou rota tem limite de tempo próprio: ele a separaria num servidor só dela, que liga do zero", () => {
  const app = join(process.cwd(), "src/app");
  const files = readdirSync(app, { recursive: true, encoding: "utf8" }).filter((f) => /(?:page|layout|route)\.tsx?$/.test(f));
  expect(files.length).toBeGreaterThan(80);
  expect(files.filter((f) => /export const maxDuration/.test(readFileSync(join(app, f), "utf8")))).toEqual([]);
});
