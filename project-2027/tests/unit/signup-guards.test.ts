import { describe, expect, it } from "vitest";
import { isDisposableEmail } from "@/lib/auth/disposable-domains";
import { checkFormToken, FORM_TOKEN_MAX_MS, FORM_TOKEN_MIN_MS, issueFormToken } from "@/lib/auth/form-token";

const SECRET = "s".repeat(40);

describe("token do formulário de cadastro", () => {
  const t0 = 1_765_000_000_000;
  const token = issueFormToken(SECRET, "signup", t0);

  it("aceita envio humano (entre 3 s e 2 h)", () => {
    expect(checkFormToken(SECRET, "signup", token, t0 + FORM_TOKEN_MIN_MS)).toBe("ok");
    expect(checkFormToken(SECRET, "signup", token, t0 + 60_000)).toBe("ok");
    expect(checkFormToken(SECRET, "signup", token, t0 + FORM_TOKEN_MAX_MS)).toBe("ok");
  });

  it("recusa envio rápido demais (robô) e token vencido", () => {
    expect(checkFormToken(SECRET, "signup", token, t0 + 500)).toBe("too_fast");
    expect(checkFormToken(SECRET, "signup", token, t0 + FORM_TOKEN_MAX_MS + 1)).toBe("expired");
  });

  it("recusa token ausente, adulterado, de outro formulário, de outro segredo ou do futuro", () => {
    expect(checkFormToken(SECRET, "signup", undefined, t0 + 10_000)).toBe("invalid");
    expect(checkFormToken(SECRET, "signup", "", t0 + 10_000)).toBe("invalid");
    expect(checkFormToken(SECRET, "signup", token.replace(/^\d/, "9"), t0 + 10_000)).toBe("invalid");
    expect(checkFormToken(SECRET, "login", token, t0 + 10_000)).toBe("invalid");
    expect(checkFormToken("x".repeat(40), "signup", token, t0 + 10_000)).toBe("invalid");
    expect(checkFormToken(SECRET, "signup", issueFormToken(SECRET, "signup", t0 + 60_000), t0)).toBe("invalid");
    expect(checkFormToken(SECRET, "signup", "x".repeat(300), t0)).toBe("invalid");
  });
});

describe("e-mails descartáveis", () => {
  it("bloqueia domínios temporários e seus subdomínios, sem afetar provedores comuns", () => {
    expect(isDisposableEmail("a@mailinator.com")).toBe(true);
    expect(isDisposableEmail("a@x.mailinator.com")).toBe(true);
    expect(isDisposableEmail("A@YOPMAIL.COM")).toBe(true);
    expect(isDisposableEmail("pessoa@gmail.com")).toBe(false);
    expect(isDisposableEmail("pessoa@outlook.com.br")).toBe(false);
    expect(isDisposableEmail("pessoa@notmailinator.com")).toBe(false);
  });
});
