import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NAV_ITEMS } from "@/components/shell/nav-items";
import { OPENING_CACHE, openingFile, rememberOpening, themeTags, withTheme } from "@/lib/client/opening";
import { addMoment, addMove, likelyNext, momentOf, parseHabits, PRELOADABLE, type Habits } from "@/lib/client/next-screen";
import { PRELOAD } from "@/lib/economy";
import { SPLASH_SCREENS, splashFile, splashLinks } from "@/lib/splash";
import { openingPages } from "../../scripts/gerar-abertura";
import { FakeCaches } from "./fake-caches";

const sha256 = (text: string) => createHash("sha256").update(text).digest("base64");
const only = (html: string, tag: string) => {
  const found = [...html.matchAll(new RegExp(`<${tag}>(.*?)</${tag}>`, "gs"))].map((m) => m[1]!);
  expect(found, tag).toHaveLength(1);
  return found[0]!;
};

describe("estrutura de abertura (scripts/gerar-abertura.tsx)", () => {
  let pages: Map<string, string>;
  beforeAll(async () => {
    pages = await openingPages();
  });

  it("uma página para cada tela do menu, com a aba dela acesa", () => {
    expect([...pages.keys()]).toEqual(NAV_ITEMS.map((i) => i.href));
    for (const [href, html] of pages) {
      expect(html, href).toMatch(new RegExp(`<a[^>]*aria-current="page"[^>]*href="${href}"|<a[^>]*href="${href}"[^>]*aria-current="page"`));
      expect(html.length, href).toBeLessThan(64 * 1024);
    }
  });

  it("nenhum dado da pessoa: só textos fixos do app", () => {
    for (const [href, html] of pages) {
      const text = html.replace(/<(script|style)>.*?<\/\1>/gs, "").replace(/<[^>]+>/g, " ");
      expect(text.replace(/2027/g, ""), href).not.toMatch(/\d|@/);
    }
  });

  it("política de segurança: só o script e o estilo da própria página", () => {
    for (const [href, html] of pages) {
      const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)![1]!;
      expect(csp, href).toContain("default-src 'none'");
      expect(csp, href).toContain(`script-src 'sha256-${sha256(only(html, "script"))}'`);
      expect(csp, href).toContain(`style-src 'sha256-${sha256(only(html, "style"))}'`);
      expect(csp, href).not.toMatch(/unsafe|\*|https?:/);
      // Nada que essa política recusaria: script com endereço, evento na marcação, estilo no elemento, endereço externo.
      expect(html, href).not.toMatch(/<script [^>]*>|\son[a-z]+="|\sstyle="|javascript:|(?:href|src)="(?!\/(?!\/))/);
    }
  });

  it("a aparência escolhida entra no lugar da clara", () => {
    const html = pages.get("/hoje")!;
    expect(html).toContain(themeTags("claro"));
    const dark = withTheme(html, "escuro");
    expect(dark).toContain('<html lang="pt-BR" data-theme="escuro">');
    expect(dark).toContain(themeTags("escuro"));
    expect(dark).not.toContain(themeTags("claro"));
    expect(withTheme(html, "auto")).toContain("(prefers-color-scheme: dark)");
    // A política de segurança não muda com a aparência: script e estilo são os mesmos.
    expect(only(dark, "style")).toBe(only(html, "style"));
  });
});

describe("o que fica guardado no aparelho (lib/client/opening.ts)", () => {
  let store: FakeCaches;
  const server = vi.fn(async (file: string) => new Response(`<html data-theme="claro">${themeTags("claro")}${file}</html>`, { headers: { "Content-Type": "text/html", "Content-Length": "1", ETag: "x", "X-Frame-Options": "DENY" } }));
  beforeEach(() => {
    store = new FakeCaches();
    server.mockClear();
    vi.stubGlobal("caches", store);
    vi.stubGlobal("fetch", server);
  });
  afterEach(() => vi.unstubAllGlobals());
  const kept = () => store.paths(OPENING_CACHE).filter((p) => p.endsWith(".html"));

  it("guarda a tela Hoje e a atual, uma vez só", async () => {
    await rememberOpening("/treino/fichas/abc", "claro", "v1");
    expect(kept()).toEqual(["/abertura/hoje.html", "/abertura/treino.html"]);
    await rememberOpening("/treino", "claro", "v1");
    await rememberOpening("/hoje", "claro", "v1");
    expect(server).toHaveBeenCalledTimes(2);
  });

  it("com os cabeçalhos de segurança do servidor, sem os que falam do arquivo original", async () => {
    await rememberOpening("/hoje", "escuro", "v1");
    const page = (await (await store.open(OPENING_CACHE)).match("/abertura/hoje.html"))!;
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    expect([page.headers.get("content-length"), page.headers.get("etag")]).toEqual([null, null]);
    expect(await page.text()).toContain('data-theme="escuro"');
  });

  it("mudou a aparência ou a versão do app: refaz tudo", async () => {
    await rememberOpening("/agenda", "claro", "v1");
    await rememberOpening("/hoje", "escuro", "v1");
    expect(kept()).toEqual(["/abertura/hoje.html"]);
    await rememberOpening("/hoje", "escuro", "v2");
    expect(server).toHaveBeenCalledTimes(4);
  });

  it("tela fora do menu (endereço inexistente no servidor) não guarda nada", async () => {
    server.mockImplementationOnce(async () => new Response("", { status: 200 })).mockImplementationOnce(async () => new Response("", { status: 404 }));
    await rememberOpening("/personalizar", "claro", "v1");
    expect(kept()).toEqual(["/abertura/hoje.html"]);
    expect(openingFile("/nutricao/agua")).toBe("/abertura/nutricao.html");
  });
});

describe("telas que ficam prontas antes (lib/client/next-screen.ts)", () => {
  /** `times` vezes o mesmo momento; em `moves` delas, a pessoa foi para a tela. */
  const live = (habits: Habits, moment: string, times: number, path = "/treino", moves = 0) => {
    for (let i = 0; i < times; i++) {
      habits = addMoment(habits, moment);
      if (i < moves) habits = addMove(habits, moment, path);
    }
    return habits;
  };

  it("sem conhecer a pessoa, vale a ordem padrão, sem a tela atual", () => {
    expect(likelyNext({}, "/hoje", PRELOAD.normal)).toEqual(["/treino", "/nutricao", "/agenda"]);
    expect(likelyNext({}, "/treino+", PRELOAD.normal)).toEqual(["/hoje", "/nutricao", "/agenda"]);
    expect(likelyNext({}, momentOf("/ajustes/perfil"), PRELOAD.normal)).toEqual(["/hoje", "/treino", "/nutricao"]);
  });

  it("depois, só as telas para onde ela costuma ir em seguida", () => {
    const habits = live(live({}, "/hoje", 12, "/evolucao", 8), "/hoje", 8, "/treino", 4);
    expect(likelyNext(habits, "/hoje", PRELOAD.normal)).toEqual(["/evolucao", "/treino"]);
    expect(likelyNext(habits, "/hoje", PRELOAD.atencao)).toEqual(["/evolucao"]);
    // Quem abre, registra e fecha não gasta nada com outras telas.
    expect(likelyNext(live({}, "/hoje+", 10), "/hoje+", PRELOAD.normal)).toEqual([]);
    expect(likelyNext(live({}, momentOf("/treino/sessao/1", true), 18), momentOf("/treino/sessao/2", true), PRELOAD.normal)).toEqual([]);
  });

  it("com as cotas apertadas: uma tela só, se for provável; depois, nenhuma", () => {
    expect(likelyNext({}, "/hoje", PRELOAD.atencao)).toEqual([]);
    expect(likelyNext(live({}, "/hoje", 10, "/treino", 10), "/hoje", PRELOAD.economia)).toEqual([]);
  });

  it("o costume recente pesa mais", () => {
    const habits = live(live({}, "/hoje", 60, "/nutricao", 60), "/hoje", 60, "/recuperacao", 60);
    expect(likelyNext(habits, "/hoje", PRELOAD.atencao)).toEqual(["/recuperacao"]);
    expect(habits["/hoje"]!.n).toBeLessThanOrEqual(41);
  });

  it("só conta telas principais, e só depois de o momento acontecer", () => {
    expect(addMove({}, "/hoje", "/treino")).toEqual({});
    expect(addMove(addMoment({}, "/hoje"), "/hoje", "/ajustes")).toEqual({ "/hoje": { n: 1, to: {} } });
  });

  it("dado estragado ou do formato anterior não quebra nada", () => {
    for (const raw of [null, "", "{", "[]", "7", '{"/treino":3}', '{"/hoje":{"n":"x","to":{}}}', '{"/hoje":{"n":2,"to":null}}', '{"/outra":{"n":2,"to":{}}}']) expect(parseHabits(raw), String(raw)).toEqual({});
    expect(parseHabits('{"/hoje+":{"n":2,"to":{"/treino":1,"/x":9,"/agenda":-1}}}')).toEqual({ "/hoje+": { n: 2, to: { "/treino": 1 } } });
  });

  it("nenhuma das telas carregadas antes grava ou conta uso ao ser montada", () => {
    for (const path of PRELOADABLE) {
      const source = readFileSync(`src/app/(app)${path}/page.tsx`, "utf8");
      expect(source, path).not.toMatch(/trackFeature|refreshPoints|\.insert\(|\.update\(|\.delete\(/);
    }
  });
});

describe("imagem de lançamento do iPhone (lib/splash.ts)", () => {
  it("uma imagem clara e uma escura para cada aparelho, no tamanho exato da tela", () => {
    const expected = SPLASH_SCREENS.flatMap(([w, h, d]) => (["claro", "escuro"] as const).map((theme) => ({ file: splashFile(w, h, d, theme), size: [w * d, h * d] })));
    for (const { file, size } of expected) {
      const png = readFileSync(`public${file}`);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual(size);
      expect(png.length, file).toBeLessThan(40 * 1024);
    }
    expect(readdirSync("public/icons/splash")).toHaveLength(new Set(expected.map((e) => e.file)).size);
  });

  it("a página aponta a imagem da aparência escolhida; no automático, as duas", () => {
    expect(splashLinks("claro").every((l) => l.href.endsWith("-claro.png"))).toBe(true);
    expect(splashLinks("escuro").every((l) => l.href.endsWith("-escuro.png"))).toBe(true);
    const auto = splashLinks("auto");
    expect(auto).toHaveLength(SPLASH_SCREENS.length * 2);
    expect(auto.filter((l) => l.media.includes("prefers-color-scheme: dark")).every((l) => l.href.endsWith("-escuro.png"))).toBe(true);
    // Uma condição repetida deixaria o iPhone escolher a imagem errada.
    expect(new Set(auto.map((l) => l.media)).size).toBe(auto.length);
  });
});
