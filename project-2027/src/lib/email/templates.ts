/**
 * Modelos dos e-mails transacionais: HTML simples (compatível com os principais leitores de
 * e-mail, com estilos inline) e versão em texto puro. Nenhum dado de saúde vai nos e-mails.
 */

export type RenderedEmail = { subject: string; html: string; text: string };

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function firstName(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first.slice(0, 40) || "olá";
}

type Block = { kind: "p"; text: string } | { kind: "button"; label: string; url: string } | { kind: "small"; text: string };

function render(subject: string, heading: string, blocks: Block[], footer: string): RenderedEmail {
  const htmlBlocks = blocks
    .map((b) => {
      if (b.kind === "button") {
        return `<p style="margin:28px 0"><a href="${escapeHtml(b.url)}" style="display:inline-block;background:#0c9a78;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 22px;border-radius:12px;font-size:16px">${escapeHtml(b.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#6b7280">Se o botão não funcionar, copie e cole este endereço no navegador:<br><span style="word-break:break-all;color:#0a9099">${escapeHtml(b.url)}</span></p>`;
      }
      if (b.kind === "small") return `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#6b7280">${escapeHtml(b.text)}</p>`;
      return `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1f2937">${escapeHtml(b.text)}</p>`;
    })
    .join("\n");
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f3f5f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:#071113;padding:20px 28px"><span style="font-size:18px;font-weight:800;letter-spacing:0.5px;color:#ffffff">PROJECT <span style="color:#2bd49b">2027</span></span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0b1215">${escapeHtml(heading)}</h1>
${htmlBlocks}
</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.5;color:#6b7280">${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    heading,
    "",
    ...blocks.map((b) => (b.kind === "button" ? `${b.label}: ${b.url}` : b.text)),
    "",
    "—",
    footer,
  ].join("\n");
  return { subject, html, text };
}

const FOOTER = "PROJECT 2027 — saúde, alimentação, treinos e hábitos. Este é um e-mail automático; não é preciso responder.";

export function verificationEmail(name: string, url: string): RenderedEmail {
  return render(
    "Confirme seu e-mail no PROJECT 2027",
    `Oi, ${firstName(name)}! Falta só confirmar seu e-mail`,
    [
      { kind: "p", text: "Para ativar sua conta e proteger seus dados, confirme que este endereço é seu." },
      { kind: "button", label: "Confirmar e-mail", url },
      { kind: "small", text: "O link vale por 24 horas. Se você não criou uma conta no PROJECT 2027, ignore este e-mail: nada será feito." },
    ],
    FOOTER,
  );
}

export function existingAccountEmail(loginUrl: string, resetUrl: string): RenderedEmail {
  return render(
    "Tentativa de cadastro com seu e-mail",
    "Este e-mail já tem uma conta",
    [
      { kind: "p", text: "Alguém (talvez você) tentou criar uma conta no PROJECT 2027 com este endereço, mas ele já está cadastrado. Nenhuma conta nova foi criada." },
      { kind: "button", label: "Entrar na minha conta", url: loginUrl },
      { kind: "p", text: `Esqueceu a senha? Crie uma nova em ${resetUrl}` },
      { kind: "small", text: "Se não foi você, ignore este e-mail. Sua conta continua protegida." },
    ],
    FOOTER,
  );
}

export function passwordResetEmail(name: string, url: string): RenderedEmail {
  return render(
    "Crie uma nova senha para o PROJECT 2027",
    `${firstName(name)}, vamos criar uma nova senha`,
    [
      { kind: "p", text: "Recebemos um pedido para redefinir a senha da sua conta." },
      { kind: "button", label: "Criar nova senha", url },
      { kind: "small", text: "O link vale por 1 hora e só pode ser usado uma vez. Se você não pediu, ignore este e-mail: sua senha atual continua valendo." },
    ],
    FOOTER,
  );
}

export function passwordChangedEmail(name: string, when: string, resetUrl: string): RenderedEmail {
  return render(
    "Sua senha foi alterada",
    `${firstName(name)}, sua senha foi alterada`,
    [
      { kind: "p", text: `A senha da sua conta no PROJECT 2027 foi alterada em ${when}. Por segurança, os outros aparelhos foram desconectados.` },
      { kind: "p", text: "Foi você? Então está tudo certo." },
      { kind: "button", label: "Não fui eu: criar nova senha", url: resetUrl },
    ],
    FOOTER,
  );
}

export function guardianEmail(teenName: string, url: string): RenderedEmail {
  const teen = firstName(teenName);
  return render(
    `${teen} quer usar o PROJECT 2027 — confirme sua autorização`,
    `Autorização para ${teen} usar o PROJECT 2027`,
    [
      {
        kind: "p",
        text: `${teen} informou que é menor de 18 anos e indicou este e-mail como o do pai, mãe ou responsável legal. O PROJECT 2027 é um app gratuito para organizar rotina, treinos, alimentação, sono, hidratação e hábitos.`,
      },
      {
        kind: "p",
        text: "Para menores de idade, o app não oferece metas de emagrecimento, dietas restritivas nem contagem de calorias, e não envia dados ao assistente de inteligência artificial externo.",
      },
      { kind: "button", label: "Ver detalhes e responder", url },
      { kind: "small", text: "O link vale por 7 dias. Se você não conhece quem fez o pedido, basta responder “Não autorizo” na página: a conta é excluída." },
    ],
    FOOTER,
  );
}
