import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from "next/constants";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serverActionsKey } from "@/lib/actions-key";
import { isOutdated, keepSuccess, OUTDATED_TITLE, resumeSuccess, showFailure } from "@/lib/client/notices";
import config from "../../next.config";

const SECRET = "segredo-so-de-teste-0123456789-abcdef";
const VARIABLE = "NEXT_SERVER_ACTIONS_ENCRYPTION_KEY";

describe("identificadores das ações do servidor", () => {
  const before = { APP_SECRET: process.env.APP_SECRET, [VARIABLE]: process.env[VARIABLE] };
  const set = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  beforeEach(() => {
    set("APP_SECRET", SECRET);
    set(VARIABLE, undefined);
  });
  afterEach(() => Object.entries(before).forEach(([name, value]) => set(name, value)));

  it("o mesmo segredo dá sempre a mesma chave, no formato que o Next espera (32 bytes)", () => {
    const key = serverActionsKey(SECRET)!;
    expect(serverActionsKey(SECRET)).toBe(key);
    expect(Buffer.from(key, "base64")).toHaveLength(32);
    // Fixa de propósito: se ela mudar, quem estiver com o app aberto na próxima publicação deixa de conseguir salvar.
    expect(key).toBe("o6OamOFy4vFOX8vKfbXKyZvR8YVVLJTAbfp3BoPA0ZM=");
  });

  it("cada ambiente tem a sua, e ela não mostra o segredo", () => {
    const key = serverActionsKey(SECRET)!;
    expect(serverActionsKey(`${SECRET}x`)).not.toBe(key);
    expect(Buffer.from(key, "base64").toString("latin1")).not.toContain("segredo");
  });

  it("a chave entra só na compilação: o servidor usa a que ficou gravada nela", () => {
    expect(config(PHASE_PRODUCTION_SERVER).reactStrictMode).toBe(true);
    expect(process.env[VARIABLE]).toBeUndefined();
    config(PHASE_PRODUCTION_BUILD);
    expect(process.env[VARIABLE]).toBe(serverActionsKey(SECRET));
  });

  it("sem segredo, vale o padrão do Next; uma chave definida à parte tem prioridade", () => {
    for (const secret of [undefined, "", "curto"]) {
      set("APP_SECRET", secret);
      config(PHASE_PRODUCTION_BUILD);
      expect(process.env[VARIABLE]).toBeUndefined();
    }
    set("APP_SECRET", SECRET);
    set(VARIABLE, "definida-a-parte");
    config(PHASE_PRODUCTION_BUILD);
    expect(process.env[VARIABLE]).toBe("definida-a-parte");
  });

  it("o Next instalado usa essa chave mesmo quando o cache da compilação traz outra", async () => {
    // Se uma versão nova do Next mudar isso, este teste avisa antes da publicação.
    vi.stubEnv("CI", "1");
    const { generateEncryptionKeyBase64 } = await import("next/dist/server/app-render/encryption-utils-server");
    const distDir = mkdtempSync(path.join(tmpdir(), "p27-acoes-"));
    mkdirSync(path.join(distDir, "cache"));
    writeFileSync(path.join(distDir, "cache", ".rscinfo"), JSON.stringify({ "encryption.key": "sorteada", "encryption.expire_at": Date.now() + 86_400_000 }));
    config(PHASE_PRODUCTION_BUILD);
    expect(await generateEncryptionKeyBase64({ isBuild: true, distDir })).toBe(serverActionsKey(SECRET));
    vi.unstubAllEnvs();
  });

  it("o registro da compilação mostra se a chave e os identificadores são os mesmos, sem revelar nenhum deles", () => {
    const report = (ids: string[], encryptionKey: string) => {
      const cwd = mkdtempSync(path.join(tmpdir(), "p27-impressao-"));
      mkdirSync(path.join(cwd, ".next", "server"), { recursive: true });
      writeFileSync(path.join(cwd, ".next/server/server-reference-manifest.json"), JSON.stringify({ node: Object.fromEntries(ids.map((id) => [id, {}])), edge: {}, encryptionKey }));
      return execFileSync(process.execPath, [path.resolve("scripts/impressao-das-acoes.mjs")], { cwd, encoding: "utf8" }).trim();
    };
    const first = report(["acao-um", "acao-dois"], "chave-secreta");
    expect(first).toMatch(/^Ações do servidor: 2 \| chave [0-9a-f]{12} \| identificadores [0-9a-f]{12}$/);
    expect(first).not.toMatch(/secreta|acao-/);
    expect(report(["acao-dois", "acao-um"], "chave-secreta")).toBe(first);
    const [, key] = first.split(" | ");
    expect(report(["acao-um"], "chave-secreta")).toContain(key!);
    expect(report(["acao-um", "acao-dois"], "outra")).not.toContain(key!);
  });
});

describe("tela aberta desde a versão anterior", () => {
  const missingFile = () => Object.assign(new Error("Failed to load chunk /_next/static/chunks/leitor.js"), { name: "ChunkLoadError" });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reconhece a ação que não existe mais e o arquivo que faltou, mas não uma falha comum", () => {
    vi.stubGlobal("navigator", { onLine: true });
    expect(isOutdated(new UnrecognizedActionError("Server Action was not found"))).toBe(true);
    expect(isOutdated(missingFile())).toBe(true);
    for (const other of [new TypeError("Failed to fetch"), new Error("Erro"), { digest: "123" }, null, undefined, "texto"]) expect(isOutdated(other)).toBe(false);
  });

  it("sem internet, o arquivo que faltou não quer dizer que o app foi atualizado", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(isOutdated(missingFile())).toBe(false);
  });

  it("o aviso fica à vista e oferece recarregar; uma falha comum mantém a mensagem de sempre", () => {
    const shown = vi.spyOn(toast, "error").mockReturnValue(1);
    showFailure(new UnrecognizedActionError("Server Action was not found"), "Sem conexão.");
    expect(shown).toHaveBeenLastCalledWith(OUTDATED_TITLE, expect.objectContaining({ duration: Infinity, action: expect.objectContaining({ label: "Recarregar" }) }));
    showFailure(new TypeError("Failed to fetch"), "Sem conexão.");
    expect(shown).toHaveBeenLastCalledWith("Sem conexão.");
  });
});

describe("confirmação que sobrevive à recarga", () => {
  const store = new Map<string, string>();
  /** Outra página: o relógio de abertura do navegador é outro. */
  const openPage = (timeOrigin: number, type = "navigate") => vi.stubGlobal("performance", { timeOrigin, now: () => 0, getEntriesByType: () => [{ type }] });
  beforeEach(() => {
    vi.useFakeTimers();
    store.clear();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    openPage(1000);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("aparece uma vez na página seguinte e nunca se repete na mesma", () => {
    const shown = vi.spyOn(toast, "success").mockReturnValue(1);
    keepSuccess("Perfil atualizado.");
    resumeSuccess();
    expect(shown).not.toHaveBeenCalled();
    openPage(2000);
    resumeSuccess();
    resumeSuccess();
    expect(shown.mock.calls).toEqual([["Perfil atualizado."]]);
  });

  it("quem recarrega a página por conta própria já viu a confirmação: ela não se repete", () => {
    const shown = vi.spyOn(toast, "success").mockReturnValue(1);
    keepSuccess("Perfil atualizado.");
    openPage(2000, "reload");
    resumeSuccess();
    openPage(3000);
    resumeSuccess();
    expect(shown).not.toHaveBeenCalled();
  });

  it("some sozinha em dez segundos: uma visita mais tarde não mostra confirmação antiga", () => {
    const shown = vi.spyOn(toast, "success").mockReturnValue(1);
    keepSuccess("Perfil atualizado.");
    const saved = store.get("p27-confirmacao")!;
    vi.advanceTimersByTime(10_001);
    expect(store.size).toBe(0);
    // Página fechada antes disso: o que ficou guardado já venceu.
    store.set("p27-confirmacao", saved);
    openPage(2000);
    resumeSuccess();
    expect(shown).not.toHaveBeenCalled();
    expect(store.size).toBe(0);
  });

  it("sem armazenamento ou com conteúdo inválido, segue sem erro", () => {
    const shown = vi.spyOn(toast, "success").mockReturnValue(1);
    openPage(2000);
    for (const value of ["{", "null", "[]", '{"message":5,"at":9999999999999}']) {
      store.set("p27-confirmacao", value);
      expect(resumeSuccess).not.toThrow();
    }
    vi.stubGlobal("sessionStorage", undefined);
    expect(() => keepSuccess("ok")).not.toThrow();
    expect(resumeSuccess).not.toThrow();
    expect(shown).not.toHaveBeenCalled();
  });
});
