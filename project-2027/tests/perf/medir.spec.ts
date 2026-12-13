import fs from "node:fs";
import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { E2E } from "../e2e/env";

/**
 * Mede as telas com rede móvel lenta (latência 150 ms, 1,6 Mbit/s) e CPU 4× mais lenta, como no
 * perfil "4G lento" do Lighthouse. Cada carregamento frio usa um contexto novo (sem cache); depois
 * mede a mesma tela com cache e a navegação entre as abas do menu inferior.
 */
const RUNS = Number(process.env.PERF_RUNS ?? 3);
const OUT_DIR = process.env.PERF_OUT ?? "test-results/perf";
const PUBLIC_PAGES = ["/", "/entrar"];
const APP_PAGES = ["/hoje", "/treino", "/nutricao", "/nutricao/receitas", "/agenda", "/evolucao", "/assistente", "/ajustes"];

type Sample = {
  url: string;
  h1: string;
  ttfb: number;
  fcp: number | null;
  lcp: number | null;
  domContentLoaded: number;
  load: number;
  tbt: number;
  cls: number;
  requests: number;
  totalKB: number;
  jsKB: number;
  cssKB: number;
  fontKB: number;
};

const OBSERVERS = `
  window.__perf = { lcp: null, longTasks: [], cls: 0 };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.longTasks.push(e.duration); }).observe({ type: "longtask", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: "layout-shift", buffered: true }); } catch {}
`;

async function throttle(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

async function collect(page: Page): Promise<Sample> {
  return page.evaluate(() => {
    const w = window as unknown as { __perf: { lcp: number | null; longTasks: number[]; cls: number } };
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
    const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const kb = (list: PerformanceResourceTiming[]) => Math.round(list.reduce((a, r) => a + (r.transferSize || 0), 0) / 102.4) / 10;
    const isJs = (r: PerformanceResourceTiming) => r.initiatorType === "script" || /\.js(\?|$)/.test(r.name);
    const isCss = (r: PerformanceResourceTiming) => /\.css(\?|$)/.test(r.name);
    const isFont = (r: PerformanceResourceTiming) => /\.(woff2?|ttf|otf)(\?|$)/.test(r.name);
    return {
      url: location.pathname,
      h1: (document.querySelector("main h1, h1")?.textContent ?? "").trim().slice(0, 40),
      ttfb: Math.round(nav.responseStart),
      fcp: fcp === null ? null : Math.round(fcp),
      lcp: w.__perf.lcp === null ? null : Math.round(w.__perf.lcp),
      domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
      load: Math.round(nav.loadEventEnd),
      tbt: Math.round(w.__perf.longTasks.reduce((a, d) => a + Math.max(0, d - 50), 0)),
      cls: Math.round(w.__perf.cls * 1000) / 1000,
      requests: res.length + 1,
      totalKB: Math.round(((nav.transferSize || 0) / 1024 + res.reduce((a, r) => a + (r.transferSize || 0), 0) / 1024) * 10) / 10,
      jsKB: kb(res.filter(isJs)),
      cssKB: kb(res.filter(isCss)),
      fontKB: kb(res.filter(isFont)),
    };
  });
}

const median = (values: number[]) => {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : Math.round(((v[mid - 1]! + v[mid]!) / 2) * 10) / 10;
};

function summarize(samples: Sample[]) {
  const keys = (Object.keys(samples[0]!) as Array<keyof Sample>).filter((k) => k !== "url" && k !== "h1");
  return { url: samples[0]!.url, h1: samples[0]!.h1, ...Object.fromEntries(keys.map((k) => [k, median(samples.map((s) => (s[k] ?? NaN) as number))])) };
}

test("desempenho das telas principais", async ({ browser }, testInfo) => {
  const use = testInfo.project.use;
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const base = {
    baseURL: E2E.baseURL,
    locale: "pt-BR",
    timezoneId: E2E.timezone,
    viewport: use.viewport,
    userAgent: use.userAgent,
    deviceScaleFactor: use.deviceScaleFactor,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    ...(E2E.remote && proxy ? { proxy: { server: proxy } } : {}),
  };
  const results: Record<string, unknown> = { device: testInfo.project.name, base: E2E.baseURL, runs: RUNS, measuredAt: new Date().toISOString(), pages: {} };
  const pages = results.pages as Record<string, unknown>;

  const measure = async (pathname: string, loggedIn: boolean) => {
    const cold: Sample[] = [];
    let warm: Sample | null = null;
    for (let i = 0; i < RUNS; i++) {
      // Contextos criados no teste herdam a sessão da configuração: as páginas públicas precisam de
      // um estado vazio explícito para abrir como quem não está logado.
      const context = await browser.newContext({ ...base, storageState: loggedIn ? E2E.storageState : { cookies: [], origins: [] } });
      await context.addInitScript(OBSERVERS);
      const page = await context.newPage();
      await throttle(context, page);
      await page.goto(pathname, { waitUntil: "load", timeout: 120_000 });
      await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(1_000);
      const sample = await collect(page);
      expect(sample.url, `a medição de ${pathname} terminou em outra tela`).toBe(pathname);
      cold.push(sample);
      if (i === RUNS - 1) {
        // Mesma tela de novo, com o cache do navegador (e o service worker, se já instalado).
        const again = await context.newPage();
        await throttle(context, again);
        await again.goto(pathname, { waitUntil: "load", timeout: 120_000 });
        await again.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => {});
        await again.waitForTimeout(1_000);
        warm = await collect(again);
      }
      await context.close();
    }
    pages[pathname] = { cold: summarize(cold), warm, samples: cold };
  };

  for (const p of PUBLIC_PAGES) await measure(p, false);
  for (const p of APP_PAGES) await measure(p, true);

  // Navegação entre as abas do menu inferior, já com o app aberto (como no dia a dia).
  const context = await browser.newContext({ ...base, storageState: E2E.storageState });
  const page = await context.newPage();
  await throttle(context, page);
  await page.goto("/hoje", { waitUntil: "load", timeout: 120_000 });
  await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => {});
  const nav = page.locator('nav[aria-label="Principal"]').filter({ visible: true }).first();
  const softNav: Record<string, number[]> = {};
  for (let round = 0; round < RUNS; round++) {
    for (const [label, url] of [
      ["Treino", /\/treino$/],
      ["Nutrição", /\/nutricao$/],
      ["Agenda", /\/agenda$/],
      ["Hoje", /\/hoje$/],
    ] as const) {
      const before = await page.locator("main h1").first().innerText().catch(() => "");
      const t0 = Date.now();
      await nav.getByRole("link", { name: label, exact: true }).click();
      await expect(page).toHaveURL(url, { timeout: 60_000 });
      await expect(page.locator("main h1").first()).not.toHaveText(before, { timeout: 60_000 });
      (softNav[label] ??= []).push(Date.now() - t0);
      await page.waitForTimeout(500);
    }
  }
  await context.close();
  results.softNavigation = Object.fromEntries(Object.entries(softNav).map(([k, v]) => [k, { median: median(v), samples: v }]));

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `${testInfo.project.name}.json`);
  fs.writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(`resultados em ${file}`);
});
