import { describe, expect, it } from "vitest";
import { ceremonyError, passkeyLabel, passkeyProvider, suggestedLabel } from "@/lib/admin/passkey-labels";
import { safeAdminPath } from "@/lib/admin/paths";

describe("passkeys: regras puras", () => {
  it("nome do aparelho vira uma linha curta e sem caracteres de controle", () => {
    expect(passkeyLabel("  iPhone\u0000\n da   Ana\u202e ")).toBe("iPhone da Ana");
    expect(passkeyLabel("x".repeat(90))).toHaveLength(40);
    expect(passkeyLabel("")).toBe("Meu aparelho");
    expect(passkeyLabel(undefined, "Notebook")).toBe("Notebook");
  });

  it("sugere o nome pelo aparelho", () => {
    expect(suggestedLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) Version/26.1 Mobile Safari/604.1")).toBe("iPhone");
    expect(suggestedLabel("Mozilla/5.0 (Linux; Android 16; SM-S938B) SamsungBrowser/29.0 Chrome/136 Mobile Safari/537.36")).toBe("Samsung");
    expect(suggestedLabel("Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/140 Mobile Safari/537.36")).toBe("Android");
    expect(suggestedLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36 Edg/140")).toBe("Computador Windows");
    expect(suggestedLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/26 Safari/605")).toBe("Mac");
  });

  it("reconhece os gerenciadores de iPhone, Samsung, Android e Windows", () => {
    expect(passkeyProvider("fbfc3007-154e-4ecc-8c0b-6e020557d7bd")).toBe("Senhas da Apple (iCloud)");
    expect(passkeyProvider("53414D53-554E-4700-0000-000000000000")).toBe("Samsung Pass");
    expect(passkeyProvider("ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4")).toBe("Gerenciador de senhas do Google");
    expect(passkeyProvider("08987058-cadc-4b81-b6e1-30de50dcbe96")).toBe("Windows Hello");
    expect(passkeyProvider("00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(passkeyProvider(null)).toBeNull();
  });

  it("explica os erros do aparelho em português", () => {
    expect(ceremonyError("NotAllowedError", "verificacao")).toMatch(/cancelada ou o tempo acabou/);
    expect(ceremonyError("InvalidStateError", "cadastro")).toMatch(/já está cadastrado/);
    expect(ceremonyError("SecurityError", "verificacao")).toMatch(/endereço oficial/);
    expect(ceremonyError(undefined, "cadastro")).toMatch(/Tente de novo/);
  });

  it("volta só para telas do próprio painel", () => {
    expect(safeAdminPath("/admin/dispositivos")).toBe("/admin/dispositivos");
    expect(safeAdminPath("/admin/seguranca/autenticador")).toBe("/admin/seguranca/autenticador");
    for (const bad of ["https://invasor.net", "//invasor.net", "/admin/../hoje", "/admin/verificar?next=/admin", "/admin/verificar", "/administrador", "javascript:alert(1)", null]) expect(safeAdminPath(bad), String(bad)).toBe("/admin");
  });
});
