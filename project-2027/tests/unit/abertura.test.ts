import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NAV_ITEMS } from "@/components/shell/nav-items";
import { OPENING_CACHE, openingFile, rememberOpening, themeTags, withTheme } from "@/lib/client/opening";
import { addVisit, mostUsed, parseVisits, PRELOADABLE } from "@/lib/client/most-used";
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

describe("telas mais usadas (lib/client/most-used.ts)", () => {
  it("sem uso para comparar, vale a ordem padrão, sem a tela atual", () => {
    expect(mostUsed({}, "/hoje", 3)).toEqual(["/treino", "/nutricao", "/agenda"]);
    expect(mostUsed({}, "/treino", 3)).toEqual(["/hoje", "/nutricao", "/agenda"]);
  });

  it("as mais abertas vêm primeiro", () => {
    let visits = {};
    for (const path of ["/evolucao", "/evolucao", "/evolucao", "/agenda", "/agenda", "/treino"]) visits = addVisit(visits, path);
    expect(mostUsed(visits, "/hoje", 3)).toEqual(["/evolucao", "/agenda", "/treino"]);
  });

  it("só conta as telas principais, e o costume recente pesa mais", () => {
    expect(addVisit({}, "/ajustes")).toEqual({});
    let visits = {};
    for (let i = 0; i < 70; i++) visits = addVisit(visits, "/treino");
    for (let i = 0; i < 60; i++) visits = addVisit(visits, "/recuperacao");
    expect(mostUsed(visits, "/hoje", 1)).toEqual(["/recuperacao"]);
  });

  it("dado estragado no aparelho não quebra nada", () => {
    for (const raw of [null, "", "{", "[]", "7", '{"/treino":"muitas","/agenda":-2,"/outra":9}']) expect(parseVisits(raw)).toEqual({});
    expect(parseVisits('{"/treino":3}')).toEqual({ "/treino": 3 });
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
