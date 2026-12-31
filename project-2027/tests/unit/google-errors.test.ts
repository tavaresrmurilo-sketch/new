import { describe, expect, it } from "vitest";
import { CALENDAR_SCOPE, classifyCalendarError, missingCalendarScope, OWN_CALENDAR_SCOPE, tokenErrorMessage } from "@/lib/google-errors";

describe("erros da API do Google Agenda", () => {
  it("API desativada no projeto (accessNotConfigured / SERVICE_DISABLED)", () => {
    expect(classifyCalendarError(403, { error: { code: 403, errors: [{ reason: "accessNotConfigured" }], status: "PERMISSION_DENIED" } })).toMatchObject({ code: "api_desativada", transient: false });
    expect(classifyCalendarError(403, { error: { code: 403, status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } })).toMatchObject({ code: "api_desativada" });
  });

  it("permissão da agenda faltando, acesso expirado e agenda inexistente", () => {
    expect(classifyCalendarError(403, { error: { errors: [{ reason: "insufficientPermissions" }] } })).toMatchObject({ code: "sem_permissao" });
    expect(classifyCalendarError(403, { error: { details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] } })).toMatchObject({ code: "sem_permissao" });
    expect(classifyCalendarError(401, { error: { code: 401, status: "UNAUTHENTICATED" } })).toMatchObject({ code: "acesso_expirado" });
    expect(classifyCalendarError(404, { error: { code: 404, status: "NOT_FOUND" } })).toMatchObject({ code: "agenda_nao_encontrada" });
  });

  it("limites e instabilidade são passageiros", () => {
    expect(classifyCalendarError(403, { error: { errors: [{ reason: "rateLimitExceeded" }] } })).toMatchObject({ code: "limite", transient: true });
    expect(classifyCalendarError(429, null)).toMatchObject({ code: "limite", transient: true });
    expect(classifyCalendarError(503, null)).toMatchObject({ code: "indisponivel", transient: true });
    expect(classifyCalendarError(400, { error: "bad" })).toMatchObject({ code: "desconhecido" });
  });

  it("mensagens de renovação do acesso", () => {
    expect(tokenErrorMessage("invalid_grant")).toMatch(/expirou ou foi revogado/);
    expect(tokenErrorMessage("invalid_client")).toMatch(/cliente ou o segredo incorretos/);
    expect(tokenErrorMessage("temporarily_unavailable")).toMatch(/Tente de novo mais tarde/);
  });
});

describe("consentimento granular do Google", () => {
  it("detecta a permissão da agenda desmarcada pelos escopos concedidos", () => {
    expect(missingCalendarScope(`openid https://www.googleapis.com/auth/userinfo.email ${CALENDAR_SCOPE}`)).toBe(false);
    expect(missingCalendarScope(`openid ${OWN_CALENDAR_SCOPE}`)).toBe(false);
    expect(missingCalendarScope("openid https://www.googleapis.com/auth/userinfo.email")).toBe(true);
    // Resposta sem o campo "scope": não dá para saber; segue o fluxo normal.
    expect(missingCalendarScope(undefined)).toBe(false);
  });
});
