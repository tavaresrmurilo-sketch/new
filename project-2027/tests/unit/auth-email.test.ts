import { afterEach, describe, expect, it } from "vitest";
import { parseIdToken } from "@/lib/auth/google-login";
import { maskEmail } from "@/lib/auth/pending-email";
import { isTestRecipient } from "@/lib/email/send";
import { firstName, guardianEmail, passwordResetEmail, verificationEmail } from "@/lib/email/templates";
import { emailConfig } from "@/lib/env";

const saved = { ...process.env };
afterEach(() => {
  for (const key of ["EMAIL_PROVIDER", "BREVO_API_KEY", "RESEND_API_KEY", "EMAIL_FROM", "EMAIL_FROM_NAME"]) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

const jwt = (claims: Record<string, unknown>) =>
  `${Buffer.from(JSON.stringify({ alg: "RS256" })).toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.assinatura`;

describe("e-mails transacionais", () => {
  it("o e-mail de confirmação traz o link no HTML e no texto, com o nome escapado", () => {
    const mail = verificationEmail('Ana <script>alert(1)</script>', "https://app.test/verificar-email?token=abc");
    expect(mail.subject).toBe("Confirme seu e-mail no PROJECT 2027");
    expect(mail.html).toContain('href="https://app.test/verificar-email?token=abc"');
    expect(mail.html).not.toContain("<script>");
    expect(mail.text).toContain("Confirmar e-mail: https://app.test/verificar-email?token=abc");
    expect(mail.text).toContain("24 horas");
  });

  it("nova senha avisa da validade de 1 hora e uso único", () => {
    const mail = passwordResetEmail("Bia", "https://app.test/redefinir-senha?token=x");
    expect(mail.text).toMatch(/1 hora e só pode ser usado uma vez/);
  });

  it("o pedido ao responsável explica as proteções para menores, sem dados de saúde", () => {
    const mail = guardianEmail("Caio Souza", "https://app.test/responsavel?token=y");
    expect(mail.subject).toContain("Caio quer usar o PROJECT 2027");
    expect(mail.text).toMatch(/sem metas de emagrecimento|não oferece metas de emagrecimento/);
    expect(mail.text).toContain("https://app.test/responsavel?token=y");
  });

  it("primeiro nome, e-mail mascarado e domínios de teste", () => {
    expect(firstName("  Maria   Clara ")).toBe("Maria");
    expect(firstName("")).toBe("olá");
    expect(maskEmail("joao.silva@gmail.com")).toBe("jo•••@gmail.com");
    expect(maskEmail("a@b.com")).toBe("a•••@b.com");
    expect(isTestRecipient("pessoa@example.com")).toBe(true);
    expect(isTestRecipient("x@algo.test")).toBe(true);
    expect(isTestRecipient("x@gmail.com")).toBe(false);
    expect(isTestRecipient("x@example.com.br")).toBe(false);
  });
});

describe("configuração do envio de e-mails", () => {
  it("sem chave ou sem remetente, o recurso fica desligado", () => {
    delete process.env.BREVO_API_KEY;
    delete process.env.RESEND_API_KEY;
    process.env.EMAIL_FROM = "contato@meuapp.com";
    expect(emailConfig()).toBeNull();
    process.env.BREVO_API_KEY = "chave";
    delete process.env.EMAIL_FROM;
    expect(emailConfig()).toBeNull();
  });

  it("aceita Brevo ou Resend e o remetente no formato Nome <email>", () => {
    process.env.BREVO_API_KEY = "chave-brevo";
    process.env.EMAIL_FROM = "Equipe 2027 <avisos@meuapp.com>";
    expect(emailConfig()).toEqual({ provider: "brevo", apiKey: "chave-brevo", fromEmail: "avisos@meuapp.com", fromName: "Equipe 2027" });
    delete process.env.BREVO_API_KEY;
    process.env.RESEND_API_KEY = "re_x";
    process.env.EMAIL_FROM = "avisos@meuapp.com";
    expect(emailConfig()).toMatchObject({ provider: "resend", fromName: "PROJECT 2027" });
    process.env.EMAIL_FROM = "sem-arroba";
    expect(emailConfig()).toBeNull();
  });
});

describe("login com Google: conferência do id_token", () => {
  const base = { iss: "https://accounts.google.com", aud: "cliente-123", sub: "g-1", email: "Pessoa@Gmail.com", email_verified: true, exp: Math.floor(Date.now() / 1000) + 600, name: "Pessoa" };

  it("aceita um token válido e normaliza o e-mail", () => {
    expect(parseIdToken(jwt(base), "cliente-123")).toEqual({ sub: "g-1", email: "pessoa@gmail.com", name: "Pessoa" });
  });

  it("recusa público, emissor, validade ou e-mail não verificado incorretos", () => {
    expect(parseIdToken(jwt({ ...base, aud: "outro" }), "cliente-123")).toBeNull();
    expect(parseIdToken(jwt({ ...base, iss: "https://evil.example" }), "cliente-123")).toBeNull();
    expect(parseIdToken(jwt({ ...base, exp: Math.floor(Date.now() / 1000) - 5 }), "cliente-123")).toBeNull();
    expect(parseIdToken(jwt({ ...base, email_verified: false }), "cliente-123")).toBeNull();
    expect(parseIdToken("lixo", "cliente-123")).toBeNull();
  });
});
