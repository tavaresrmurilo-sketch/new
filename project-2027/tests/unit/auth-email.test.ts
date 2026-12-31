import { afterEach, describe, expect, it } from "vitest";
import { parseIdToken } from "@/lib/auth/google-login";
import { maskEmail } from "@/lib/auth/pending-email";
import { deliveryFromEvents, isFreeMailbox } from "@/lib/email/delivery-state";
import { classifyBrevoError, classifyNetworkError, classifyResendError, failureLogText, isDuplicateOfAcceptedSend, sanitizeProviderMessage } from "@/lib/email/errors";
import { isTestRecipient } from "@/lib/email/send";
import { accessNoticeEmail, confirmationCodeEmail, firstName, guardianEmail, passwordChangedEmail, passwordResetEmail, testEmail, verificationEmail } from "@/lib/email/templates";
import { brevoKeyKind, emailConfig, emailFromVariable } from "@/lib/env";

const saved = { ...process.env };
afterEach(() => {
  for (const key of ["EMAIL_PROVIDER", "BREVO_API_KEY", "RESEND_API_KEY", "EMAIL_FROM", "EMAIL_FORM", "EMAIL_FROM_NAME", "APP_URL"]) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

const jwt = (claims: Record<string, unknown>) =>
  `${Buffer.from(JSON.stringify({ alg: "RS256" })).toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.assinatura`;

describe("e-mails transacionais", () => {
  it("o e-mail de confirmação traz o link no HTML e no texto, com o nome escapado", () => {
    const mail = verificationEmail('Ana <script>alert(1)</script>', "https://app.test/verificar-email?token=abc");
    expect(mail.subject).toBe("Confirme seu e-mail no NEXVITA");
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
    expect(mail.subject).toContain("Caio quer usar o NEXVITA");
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
    expect(emailConfig()).toMatchObject({ provider: "resend", fromName: "NEXVITA" });
    process.env.EMAIL_FROM = "sem-arroba";
    expect(emailConfig()).toBeNull();
  });
});

describe("remetente e chave com erros comuns de cadastro na Vercel", () => {
  it("aceita EMAIL_FORM (letras trocadas) quando EMAIL_FROM não existe, e EMAIL_FROM tem prioridade", () => {
    process.env.BREVO_API_KEY = "xkeysib-abc";
    delete process.env.EMAIL_FROM;
    process.env.EMAIL_FORM = "PROJECT 2027 <avisos@meuapp.com>";
    expect(emailFromVariable()).toBe("EMAIL_FORM");
    expect(emailConfig()).toMatchObject({ provider: "brevo", fromEmail: "avisos@meuapp.com", fromName: "NEXVITA" });
    process.env.EMAIL_FROM = "Outro <outro@meuapp.com>";
    expect(emailFromVariable()).toBe("EMAIL_FROM");
    expect(emailConfig()).toMatchObject({ fromEmail: "outro@meuapp.com", fromName: "Outro" });
  });

  it("o remetente que ficou com o nome anterior na configuração passa a usar o nome do app; outro nome escolhido fica como está", () => {
    process.env.BREVO_API_KEY = "xkeysib-abc";
    for (const from of ["PROJECT 2027 <avisos@meuapp.com>", "Project 2027 <avisos@meuapp.com>", "avisos@meuapp.com"]) {
      process.env.EMAIL_FROM = from;
      expect(emailConfig()).toMatchObject({ fromName: "NEXVITA", fromEmail: "avisos@meuapp.com" });
    }
    process.env.EMAIL_FROM = "Equipe 2027 <avisos@meuapp.com>";
    expect(emailConfig()).toMatchObject({ fromName: "Equipe 2027" });
  });

  it("ignora aspas coladas no valor, no nome e na chave", () => {
    process.env.BREVO_API_KEY = '"xkeysib-abc"';
    process.env.EMAIL_FROM = '"PROJECT 2027 <avisos@meuapp.com>"';
    expect(emailConfig()).toEqual({ provider: "brevo", apiKey: "xkeysib-abc", fromEmail: "avisos@meuapp.com", fromName: "NEXVITA" });
    process.env.EMAIL_FROM = '"Equipe 2027" <avisos@meuapp.com>';
    expect(emailConfig()).toMatchObject({ fromName: "Equipe 2027", fromEmail: "avisos@meuapp.com" });
    process.env.EMAIL_FROM = "'avisos@meuapp.com'";
    expect(emailConfig()).toMatchObject({ fromName: "NEXVITA", fromEmail: "avisos@meuapp.com" });
  });

  it("identifica pelo prefixo a chave SMTP colada no lugar da chave de API", () => {
    process.env.BREVO_API_KEY = "xsmtpsib-123";
    expect(brevoKeyKind()).toBe("smtp");
    process.env.BREVO_API_KEY = "xkeysib-123";
    expect(brevoKeyKind()).toBe("api");
    delete process.env.BREVO_API_KEY;
    expect(brevoKeyKind()).toBeNull();
  });
});

describe("falhas de envio traduzidas a partir da resposta da Brevo", () => {
  it("IP não autorizado, chave recusada, conta inativa e sem permissão", () => {
    const ip = classifyBrevoError(401, {
      code: "unauthorized",
      message: "We have detected you are using an unrecognised IP address 2600:1f18::1. If you performed this action make sure to add the new IP address in this link: https://app.brevo.com/security/authorised_ips",
    });
    expect(ip).toMatchObject({ code: "ip_bloqueado", status: 401, retryable: false });
    expect(classifyBrevoError(401, { code: "unauthorized", message: "Key not found" })).toMatchObject({ code: "chave_invalida", retryable: false });
    expect(classifyBrevoError(403, { code: "permission_denied", message: "Your SMTP account is not yet activated. Please contact us" })).toMatchObject({ code: "conta_inativa" });
    expect(classifyBrevoError(403, { code: "permission_denied", message: "Unauthorized action" })).toMatchObject({ code: "sem_permissao" });
  });

  it("remetente não validado, destinatário inválido, créditos, excesso de pedidos e instabilidade", () => {
    expect(classifyBrevoError(400, { code: "invalid_parameter", message: "Sending has been rejected because the sender you used avisos@gmail.com is not valid." })).toMatchObject({ code: "remetente_invalido" });
    expect(classifyBrevoError(400, { code: "invalid_parameter", message: "email is not valid in to" })).toMatchObject({ code: "destinatario_invalido" });
    expect(classifyBrevoError(402, { code: "not_enough_credits", message: "Not enough credits" })).toMatchObject({ code: "sem_creditos", retryable: false });
    expect(classifyBrevoError(429, { code: "too_many_requests", message: "Too many requests" })).toMatchObject({ code: "excesso_pedidos", retryable: true });
    expect(classifyBrevoError(502, null)).toMatchObject({ code: "indisponivel", retryable: true, detail: "HTTP 502" });
    expect(classifyBrevoError(400, { code: "missing_parameter", message: "subject is missing" })).toMatchObject({ code: "requisicao_invalida" });
  });

  it("o texto guardado nunca leva endereços de e-mail", () => {
    const f = classifyBrevoError(400, { code: "invalid_parameter", message: "Sending has been rejected because the sender you used avisos@gmail.com is not valid. Contact: suporte.x+1@empresa.com.br" });
    expect(f.detail).not.toMatch(/@/);
    expect(f.detail).toContain("[e-mail]");
    expect(failureLogText(f)).toMatch(/^remetente_invalido \(HTTP 400\): /);
    expect(sanitizeProviderMessage("a\n  b   c")).toBe("a b c");
  });

  it("rede e tempo esgotado: tempo esgotado só é repetido com chave de idempotência", () => {
    const timeout = new Error("The operation was aborted due to timeout");
    timeout.name = "TimeoutError";
    expect(classifyNetworkError(timeout)).toMatchObject({ code: "tempo_esgotado", retryable: false, status: null });
    expect(classifyNetworkError(timeout, { idempotent: true })).toMatchObject({ code: "tempo_esgotado", retryable: true });
    expect(classifyNetworkError(new TypeError("fetch failed"))).toMatchObject({ code: "rede", retryable: true });
  });

  it("chave de idempotência repetida (duplicate_parameter) quer dizer que a primeira tentativa foi aceita", () => {
    const duplicate = classifyBrevoError(400, { code: "duplicate_parameter", message: "Request with this idempotency key was already processed" });
    expect(duplicate.providerCode).toBe("duplicate_parameter");
    expect(isDuplicateOfAcceptedSend(duplicate)).toBe(true);
    expect(isDuplicateOfAcceptedSend(classifyBrevoError(400, { code: "invalid_parameter", message: "x" }))).toBe(false);
    expect(isDuplicateOfAcceptedSend(classifyBrevoError(401, { code: "duplicate_parameter" }))).toBe(false);
  });

  it("Resend: chave, cota e domínio", () => {
    expect(classifyResendError(401, { name: "missing_api_key", message: "Missing API key" })).toMatchObject({ code: "chave_invalida" });
    expect(classifyResendError(429, { name: "daily_quota_exceeded", message: "You have reached your daily email sending quota" })).toMatchObject({ code: "sem_creditos", retryable: false });
    expect(classifyResendError(403, { name: "validation_error", message: "The example.org domain is not verified" })).toMatchObject({ code: "remetente_invalido" });
  });
});

describe("situação da entrega pelos eventos da Brevo", () => {
  it("falha definitiva vence; entregue vence adiado; sem eventos úteis fica pendente", () => {
    expect(deliveryFromEvents([{ event: "requests" }])).toBeNull();
    expect(deliveryFromEvents([{ event: "requests" }, { event: "delivered" }, { event: "opened" }])).toEqual({ state: "entregue", detail: null });
    expect(deliveryFromEvents([{ event: "softBounces", reason: "Mailbox full" }, { event: "requests" }])).toEqual({ state: "adiado", detail: "Mailbox full" });
    expect(deliveryFromEvents([{ event: "softBounces" }, { event: "delivered" }])).toMatchObject({ state: "entregue" });
    expect(deliveryFromEvents([{ event: "delivered" }, { event: "hardBounces", reason: "550 5.1.1 <ana@exemplo.com.br> user unknown" }])).toEqual({
      state: "falhou",
      detail: "550 5.1.1 <[e-mail]> user unknown",
    });
    expect(deliveryFromEvents([{ event: "blocked" }])).toMatchObject({ state: "falhou" });
    expect(deliveryFromEvents([{ event: "delivered" }, { event: "spam" }])).toMatchObject({ state: "spam" });
  });

  it("remetentes de provedores gratuitos", () => {
    expect(isFreeMailbox("alguem@gmail.com")).toBe(true);
    expect(isFreeMailbox("alguem@Yahoo.com.br")).toBe(true);
    expect(isFreeMailbox("avisos@meuapp.com")).toBe(false);
  });
});

describe("aparência dos e-mails (identidade do app)", () => {
  it("cabeçalho com o ícone do app, cores da marca, resumo de prévia e links do rodapé", () => {
    process.env.APP_URL = "https://app.test";
    const mail = verificationEmail("Ana", "https://app.test/verificar-email?token=abc");
    expect(mail.html).toContain('<html lang="pt-BR">');
    expect(mail.html).toContain('src="https://app.test/icons/icon-192.png"');
    // O coração, o eletrocardiograma duplo, o verde do botão e da segunda parte do nome e Times New Roman: a mesma identidade das telas.
    expect(mail.html).toContain('src="https://app.test/icons/ecg.png"');
    expect(mail.html).toContain("background:#028507");
    expect(mail.html).toContain('NEX<span style="color:#049903">VITA</span>');
    expect(mail.html).toContain("NEXVITA — anteriormente PROJECT 2027.");
    expect(mail.html).toContain("'Times New Roman'");
    expect(mail.html).toContain("Confirme seu endereço para ativar a conta. O link vale por 24 horas.");
    expect(mail.html).toContain('href="https://app.test/privacidade"');
    expect(mail.html).toContain('href="https://app.test/termos"');
    expect(mail.html).toContain("Se o botão não funcionar");
    // O endereço por extenso é texto (não link): fica fora do rastreio de cliques do provedor.
    expect(mail.html).toContain('<span style="color:#027f02;word-break:break-all">https://app.test/verificar-email?token=abc</span>');
    expect(mail.html.match(/href="https:\/\/app\.test\/verificar-email\?token=abc"/g)).toHaveLength(1);
    expect(mail.text).toContain("Abrir o NEXVITA: https://app.test");
  });

  it("todos os modelos têm assunto, botão com link e versão em texto", () => {
    process.env.APP_URL = "https://app.test";
    const mails = [
      verificationEmail("Ana", "https://app.test/v?token=1"),
      confirmationCodeEmail("123456", "https://app.test/ajustes#seguranca"),
      accessNoticeEmail({
        subject: "Aparelho novo autorizado no painel",
        did: "Ana autorizou um aparelho novo a entrar no painel",
        when: "22/12/2026, 14:05",
        device: "iPhone (iOS 26.1) · Safari",
        button: { label: "Não reconheço: ver aparelhos", url: "https://app.test/admin/dispositivos" },
        ifNot: "Se ninguém da equipe fez isso, revogue os aparelhos.",
      }),
      passwordResetEmail("Bia", "https://app.test/r?token=2"),
      passwordChangedEmail("Caio", "17/12/2026 10:00", "https://app.test/recuperar-senha"),
      guardianEmail("Duda", "https://app.test/responsavel?token=3"),
      testEmail("Eva", "https://app.test/admin/sistema#emails"),
    ];
    for (const m of mails) {
      expect(m.subject.length).toBeGreaterThan(10);
      expect(m.html).toMatch(/<a href="https:\/\/app\.test\/[^"]+" target="_blank" style="display:inline-block/);
      expect(m.text.length).toBeGreaterThan(80);
      expect(m.html).not.toMatch(/undefined|null/);
    }
    // O código de confirmação não se confunde com o de acesso, e o aviso diz o que, quando e onde.
    expect(mails[1]!.subject).toBe("123456 é o código para confirmar a mudança na sua conta");
    expect(mails[1]!.text).toMatch(/não serve para entrar na conta/);
    expect(mails[2]!.text).toContain("Ana autorizou um aparelho novo a entrar no painel em 22/12/2026, 14:05, em iPhone (iOS 26.1) · Safari.");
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
