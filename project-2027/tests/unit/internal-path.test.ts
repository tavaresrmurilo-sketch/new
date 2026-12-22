import { describe, expect, it } from "vitest";
import { internalPath } from "@/lib/internal-path";

describe("caminho interno pedido de fora (next do login, avisos e links da IA)", () => {
  it("aceita telas do app, com busca e âncora", () => {
    for (const path of ["/hoje", "/agenda?d=2026-12-22", "/ajustes#seguranca", "/ajuda?q=dor%20nas%20costas", "/ajuda?q=https://exemplo.com//a", "/notificacoes/abrir/7b1c"]) expect(internalPath(path), path).toBe(path);
  });

  // O que cada um destes textos abre é o próprio navegador (URL) que diz: nenhum pode sair do app.
  it("recusa tudo o que o navegador entenderia como outro site", () => {
    const hostile = ["//externo.example", "/\\externo.example", "\\\\externo.example", "/\t/externo.example", "/\n/externo.example", "/\r\n/externo.example", "/.//externo.example", "/a/..//externo.example", "/%2e//externo.example", "https://externo.example", "javascript:alert(1)", " /hoje", "hoje", "", null, undefined, 7, ["/hoje"], `/${"a".repeat(600)}`];
    for (const path of hostile) expect(internalPath(path), JSON.stringify(path)).toBeNull();
  });

  it("o resultado nunca sai do app, mesmo interpretado duas vezes", () => {
    const parts = ["/", "\\", ".", "..", "\t", "\n", "%2f", "%5c", "%09", "externo.example", "@", ":", "?", "#", " "];
    let accepted = 0;
    for (const a of parts) for (const b of parts) for (const c of parts) for (const d of parts) {
      const path = internalPath(`/${a}${b}${c}${d}`);
      if (path === null) continue;
      accepted += 1;
      expect(new URL(path, "https://app.example/entrar").origin, JSON.stringify([a, b, c, d])).toBe("https://app.example");
    }
    expect(accepted).toBeGreaterThan(5000);
  });
});
