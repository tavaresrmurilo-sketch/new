import { readFileSync } from "node:fs";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeCaches } from "./fake-caches";

/**
 * O service worker de verdade (public/sw.js), num navegador de mentira. Ele fica entre a pessoa e o app em toda
 * abertura: um erro aqui deixaria o app sem abrir, e por isso as regras dele são conferidas uma a uma.
 */
const ORIGIN = "https://app.teste";
const CODE = readFileSync("public/sw.js", "utf8");
const OPENING = "p27-abertura";

type Window = { id: string; visibilityState: "visible" | "hidden"; url?: string };
type Launch = { referrer?: string; method?: string; mode?: string; id?: string };

function start() {
  const caches = new FakeCaches(async (path) => new Response(path === "/offline.html" ? "Sem conexão" : path));
  const listeners = new Map<string, (event: unknown) => void>();
  const windows: Window[] = [];
  const server = vi.fn<(input: string | { url: string }, init?: RequestInit) => Promise<Response>>(async (input) => new Response(`servidor ${typeof input === "string" ? input : input.url}`));
  const background: Array<Promise<unknown>> = [];
  /** No navegador, um endereço relativo vale a partir do site; no Node, `Response.redirect` exige o completo. */
  class SwResponse extends Response {
    static override redirect(url: string, status?: number) {
      return Response.redirect(new URL(url, ORIGIN), status);
    }
  }
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(name, listener),
    skipWaiting: vi.fn(async () => undefined),
    clients: { matchAll: async () => windows, claim: vi.fn(async () => undefined), openWindow: vi.fn() },
  };
  vm.runInNewContext(CODE, {
    self,
    caches,
    fetch: server,
    Response: SwResponse,
    URL,
    // Pelos nomes globais, para valerem os relógios de mentira do teste.
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
  });

  const emit = async (name: string) => {
    const waits: Array<Promise<unknown>> = [];
    listeners.get(name)!({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  /** O que a pessoa recebe ao abrir `path`; null quando o service worker não se mete. */
  const get = async (path: string, { referrer = "", method = "GET", mode = "navigate", id = "nova" }: Launch = {}) => {
    let answer: Promise<Response> | null = null;
    listeners.get("fetch")!({
      request: { method, url: new URL(path, ORIGIN).href, mode, referrer, headers: new Headers({ Accept: "text/html" }) },
      resultingClientId: id,
      respondWith: (p: Promise<Response>) => (answer = Promise.resolve(p)),
      waitUntil: (p: Promise<unknown>) => background.push(p),
    });
    return answer as Promise<Response> | null;
  };
  const text = async (path: string, launch?: Launch) => (await get(path, launch))?.text();
  const remember = async (...sections: string[]) => {
    const cache = await caches.open(OPENING);
    for (const s of sections) await cache.put(`/abertura/${s}.html`, new Response(`estrutura ${s}`));
  };
  return { caches, server, windows, background, self, emit, get, text, remember };
}

let sw: ReturnType<typeof start>;
beforeEach(() => {
  sw = start();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("abertura do app", () => {
  it("sem estrutura guardada, a página vem do servidor, como sempre", async () => {
    expect(await sw.text("/hoje")).toBe(`servidor ${ORIGIN}/hoje`);
    expect(sw.server).toHaveBeenCalledTimes(1);
  });

  it("mostra a estrutura na hora e, na recarga, entrega a resposta que já estava a caminho (um pedido só)", async () => {
    await sw.remember("hoje");
    let deliver!: (r: Response) => void;
    sw.server.mockImplementationOnce(() => new Promise((resolve) => (deliver = resolve)));
    expect(await sw.text("/hoje")).toBe("estrutura hoje");

    // A estrutura pergunta se a página de verdade chegou: só ouve a resposta quando ela existe.
    let ready = false;
    const asked = sw.get("/abertura/pronta?para=%2Fhoje", { mode: "cors" }).then((r) => {
      ready = true;
      return r!.status;
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(ready).toBe(false);
    deliver(new Response("tela de verdade", { headers: { "Content-Security-Policy": "a da página" } }));
    expect(await asked).toBe(204);

    const page = await sw.get("/hoje", { id: "recarga" });
    expect(page!.headers.get("content-security-policy")).toBe("a da página");
    expect(await page!.text()).toBe("tela de verdade");
    expect(sw.server).toHaveBeenCalledTimes(1);
    // O pedido leva o login e não segue desvios sozinho: um "entre de novo" chega ao navegador como desvio.
    expect(sw.server.mock.calls[0]).toEqual([`${ORIGIN}/hoje`, expect.objectContaining({ redirect: "manual", credentials: "same-origin" })]);

    // Vale uma vez: atualizar a tela depois disso busca os dados de novo.
    sw.windows.push({ id: "recarga", visibilityState: "visible" });
    expect(await sw.text("/hoje", { id: "outra" })).toBe(`servidor ${ORIGIN}/hoje`);
  });

  it("a resposta guardada é de um endereço só: outra tela, ou outro dia, pede a sua", async () => {
    await sw.remember("treino");
    await sw.text("/treino?dia=1");
    sw.windows.push({ id: "aberta", visibilityState: "visible" });
    expect(await sw.text("/treino?dia=2", { id: "outra" })).toBe(`servidor ${ORIGIN}/treino?dia=2`);
  });

  it("serve a estrutura da seção para as telas dentro dela", async () => {
    await sw.remember("nutricao");
    expect(await sw.text("/nutricao/agua")).toBe("estrutura nutricao");
    expect(await sw.text("/agenda")).toBe(`servidor ${ORIGIN}/agenda`);
  });

  it("com uma janela à vista, a tela atual fica até a próxima chegar: nada de estrutura", async () => {
    await sw.remember("hoje");
    sw.windows.push({ id: "aberta", visibilityState: "visible" });
    expect(await sw.text("/hoje")).toBe(`servidor ${ORIGIN}/hoje`);
    // Só com janelas escondidas (o app em segundo plano), é abertura.
    sw.windows[0]!.visibilityState = "hidden";
    expect(await sw.text("/hoje")).toBe("estrutura hoje");
  });

  it("vindo de uma tela do site (entrar na conta, por exemplo), não é abertura", async () => {
    await sw.remember("hoje");
    expect(await sw.text("/hoje", { referrer: `${ORIGIN}/entrar` })).toBe(`servidor ${ORIGIN}/hoje`);
    expect(await sw.text("/hoje", { referrer: "https://app.teste.outro-site.com/" })).toBe("estrutura hoje");
  });

  it("o endereço do site leva à tela Hoje sem perguntar ao servidor, só com a conta conectada", async () => {
    expect(await sw.text("/")).toBe(`servidor ${ORIGIN}/`);
    await sw.remember("hoje");
    const direct = await sw.get("/");
    expect([direct!.status, direct!.headers.get("location")]).toEqual([307, `${ORIGIN}/hoje`]);
    expect(sw.server).toHaveBeenCalledTimes(1);
  });

  it("sem internet: a estrutura aparece e logo dá lugar ao aviso", async () => {
    await sw.emit("install");
    await sw.remember("hoje");
    sw.server.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await sw.text("/hoje")).toBe("estrutura hoje");
    expect((await sw.get("/abertura/pronta?para=%2Fhoje", { mode: "cors" }))!.status).toBe(204);
    expect(await sw.text("/hoje", { id: "recarga" })).toBe("Sem conexão");
    expect(await sw.text("/ajustes")).toBe("Sem conexão");
  });

  it("se o navegador desligar o service worker no meio, a recarga vai ao servidor em vez de esperar para sempre", async () => {
    await sw.remember("hoje");
    expect((await sw.get("/abertura/pronta?para=%2Fhoje", { mode: "cors" }))!.status).toBe(204);
    sw.windows.push({ id: "estrutura", visibilityState: "visible" });
    expect(await sw.text("/hoje", { id: "recarga" })).toBe(`servidor ${ORIGIN}/hoje`);
  });

  it("a resposta que ninguém buscou é descartada em 20 segundos: tem dados da pessoa", async () => {
    vi.useFakeTimers();
    await sw.remember("hoje");
    const cancel = vi.fn();
    sw.server.mockImplementationOnce(async () => new Response(new ReadableStream({ cancel })));
    await sw.get("/hoje").then((r) => r!.text());
    await vi.advanceTimersByTimeAsync(19_000);
    expect(cancel).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(cancel).toHaveBeenCalledTimes(1);
    await Promise.all(sw.background);
    sw.windows.push({ id: "estrutura", visibilityState: "visible" });
    expect(await sw.text("/hoje", { id: "recarga" })).toBe(`servidor ${ORIGIN}/hoje`);
  });
});

describe("arquivos e atualização", () => {
  it("nunca guarda páginas nem respostas com dados da pessoa", async () => {
    await sw.emit("install");
    await sw.remember("hoje");
    await sw.text("/hoje");
    await sw.text("/hoje", { id: "recarga" });
    await sw.text("/treino");
    expect(await sw.get("/api/export", { mode: "cors" })).toBeNull();
    expect(await sw.get("/hoje", { mode: "cors" })).toBeNull();
    expect(await sw.get("/hoje", { method: "POST" })).toBeNull();
    expect(await sw.get("https://outro.teste/_next/static/a.js", { mode: "cors" })).toBeNull();
    const names = await sw.caches.keys();
    expect(names.flatMap((n) => sw.caches.paths(n))).toEqual(["/icons/badge-96.png", "/icons/icon-192.png", "/offline.html", "/abertura/hoje.html"]);
  });

  it("arquivos com versão no nome vêm do aparelho depois da primeira vez; falha não é guardada", async () => {
    sw.server.mockImplementationOnce(async () => new Response("falhou", { status: 500 }));
    expect(await sw.text("/_next/static/a.js", { mode: "no-cors" })).toBe("falhou");
    expect(await sw.text("/_next/static/a.js", { mode: "no-cors" })).toBe(`servidor ${ORIGIN}/_next/static/a.js`);
    await Promise.all(sw.background);
    await sw.text("/_next/static/a.js", { mode: "no-cors" });
    expect(sw.server).toHaveBeenCalledTimes(2);
  });

  it("ao atualizar, apaga as cópias antigas e mantém a estrutura de abertura", async () => {
    await sw.remember("hoje");
    await (await sw.caches.open("p27-v5")).put("/velho", new Response(""));
    await (await sw.caches.open("de-outro-app")).put("/x", new Response(""));
    await sw.emit("install");
    await sw.emit("activate");
    const names = await sw.caches.keys();
    expect(names).toContain(OPENING);
    expect(names).toContain("de-outro-app");
    expect(names).not.toContain("p27-v5");
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });
});
