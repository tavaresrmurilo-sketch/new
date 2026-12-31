import { APP_NAME, APP_NAME_IN_TRANSITION, WORDMARK } from "@/lib/brand";
import { appUrl } from "@/lib/env";

/**
 * Modelos dos e-mails transacionais com a identidade do app (fundo branco, o coração azul com o pulso
 * verde, botão azul e Times New Roman). Tabelas com estilos inline, que funcionam no Gmail, Outlook,
 * Apple Mail e celulares, e versão em texto puro. Nenhum dado de
 * saúde vai nos e-mails. O endereço de cada link também vai escrito por extenso, como texto: o
 * provedor reescreve os links clicáveis para contar cliques (no plano gratuito da Brevo isso não
 * pode ser desligado), e o texto continua levando direto ao app mesmo se o domínio de rastreio
 * estiver bloqueado na rede de quem recebe.
 */

export type RenderedEmail = { subject: string; html: string; text: string };

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function firstName(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first.slice(0, 40) || "olá";
}

type Block =
  | { kind: "p"; text: string }
  | { kind: "code"; code: string }
  | { kind: "button"; label: string; url: string }
  | { kind: "link"; before: string; label: string; url: string }
  | { kind: "small"; text: string }
  | { kind: "note"; text: string };

const COLORS = {
  /** Fundo, cartão, textos, contornos e botões das telas do app (globals.css). */
  page: "#ffffff",
  card: "#ffffff",
  heading: "#020245",
  body: "#0b0d52",
  muted: "#353c78",
  link: "#027f02",
  button: "#028507",
  year: "#049903",
  border: "#93c5fd",
  line: "#aed4fd",
  footer: "#f4f9fe",
  note: "#e6f3fe",
} as const;

// Tinos e Liberation Serif têm as mesmas medidas da Times (Android e Linux).
const FONT = "'Times New Roman',Times,Tinos,'Liberation Serif',serif";

/** Endereço público do app (links do rodapé e o ícone do cabeçalho). */
function baseUrl(): string {
  return appUrl() ?? "http://localhost:3000";
}

function blockHtml(b: Block): string {
  if (b.kind === "code") {
    return `<p style="margin:22px 0 20px;padding:18px 0;border-radius:12px;background:${COLORS.note};text-align:center;font-family:${FONT};font-size:40px;font-weight:700;letter-spacing:10px;color:${COLORS.heading}">${escapeHtml(b.code)}</p>`;
  }
  if (b.kind === "button") {
    const url = escapeHtml(b.url);
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 20px"><tr><td style="border-radius:12px;background:${COLORS.button}"><a href="${url}" target="_blank" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:18px;font-weight:700;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:12px">${escapeHtml(b.label)}</a></td></tr></table>
<p style="margin:0 0 18px;font-size:15px;line-height:1.5;color:${COLORS.muted}">Se o botão não funcionar, copie e cole este endereço no navegador:<br><span style="color:${COLORS.link};word-break:break-all">${url}</span></p>`;
  }
  if (b.kind === "link") {
    return `<p style="margin:0 0 14px;font-size:18px;line-height:1.55;color:${COLORS.body}">${escapeHtml(b.before)} <a href="${escapeHtml(b.url)}" target="_blank" style="color:${COLORS.link};font-weight:600;text-decoration:underline">${escapeHtml(b.label)}</a></p>`;
  }
  if (b.kind === "note") {
    return `<p style="margin:18px 0 0;padding:12px 14px;background:${COLORS.note};border-radius:12px;font-size:15px;line-height:1.5;color:${COLORS.body}">${escapeHtml(b.text)}</p>`;
  }
  if (b.kind === "small") return `<p style="margin:16px 0 0;font-size:15px;line-height:1.5;color:${COLORS.muted}">${escapeHtml(b.text)}</p>`;
  return `<p style="margin:0 0 14px;font-size:18px;line-height:1.55;color:${COLORS.body}">${escapeHtml(b.text)}</p>`;
}

function render(subject: string, preheader: string, heading: string, blocks: Block[], footer: string): RenderedEmail {
  const base = baseUrl();
  const link = (path: string, label: string) => `<a href="${escapeHtml(`${base}${path}`)}" target="_blank" style="color:${COLORS.link};text-decoration:underline">${label}</a>`;
  // Espaços invisíveis depois do resumo: o leitor de e-mail não completa a prévia com o corpo.
  const filler = "&#8199;&#65279;&#847; ".repeat(40);
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(subject)}</title><style>@media (max-width:359px){.ecg{display:none!important}}</style></head>
<body style="margin:0;padding:0;background:${COLORS.page};font-family:${FONT};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${COLORS.page};mso-hide:all">${escapeHtml(preheader)}${filler}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.page}"><tr><td align="center" style="padding:24px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border:1px solid ${COLORS.border};border-radius:16px;border-collapse:separate">
<tr><td style="background:${COLORS.card};border-radius:16px 16px 0 0;padding:16px 16px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="40" style="padding-right:10px;vertical-align:middle"><img src="${escapeHtml(`${base}/icons/icon-192.png`)}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border:0"></td>
<td style="padding-left:12px;border-left:1px solid ${COLORS.line};vertical-align:middle;white-space:nowrap;font-family:${FONT};font-size:18px;font-weight:700;color:${COLORS.heading}">${WORDMARK[0]}<span style="color:${COLORS.year}">${WORDMARK[1]}</span></td>
<td class="ecg" align="right" style="padding-left:10px;vertical-align:middle"><img src="${escapeHtml(`${base}/icons/ecg.png`)}" width="106" height="14" alt="" style="display:block;width:106px;height:14px;border:0"></td>
</tr></table>
</td></tr>
<tr><td style="background:${COLORS.card};border-top:1px solid ${COLORS.line};padding:26px 20px 24px">
<h1 style="margin:0 0 18px;font-size:26px;line-height:1.2;font-weight:700;color:${COLORS.heading}">${escapeHtml(heading)}</h1>
${blocks.map(blockHtml).join("\n")}
</td></tr>
<tr><td style="background:${COLORS.footer};border-top:1px solid ${COLORS.line};border-radius:0 0 16px 16px;padding:16px 20px;font-size:14px;line-height:1.55;color:${COLORS.muted}">${escapeHtml(footer)}<br>${link("/", `Abrir o ${APP_NAME}`)} · ${link("/privacidade", "Privacidade")} · ${link("/termos", "Termos de uso")}</td></tr>
</table>
</td></tr></table>
</body></html>`;
  const text = [
    heading,
    "",
    ...blocks.map((b) => (b.kind === "code" ? `Código: ${b.code}` : b.kind === "button" ? `${b.label}: ${b.url}` : b.kind === "link" ? `${b.before} ${b.label}: ${b.url}` : b.text)),
    "",
    "—",
    footer,
    `Abrir o ${APP_NAME}: ${base}`,
  ].join("\n");
  return { subject, html, text };
}

const FOOTER = `${APP_NAME_IN_TRANSITION}. Saúde, alimentação, treinos e hábitos. Este é um e-mail automático; não é preciso responder.`;

/** Código de acesso (entrar ou criar conta). O código vai no assunto para aparecer na notificação. */
export function loginCodeEmail(code: string): RenderedEmail {
  return render(
    `${code} é o seu código do ${APP_NAME}`,
    "Use este código para entrar ou criar sua conta. Ele vale por 10 minutos.",
    "Seu código de acesso",
    [
      { kind: "p", text: `Digite este código na tela do ${APP_NAME} para continuar:` },
      { kind: "code", code },
      { kind: "small", text: `Ele vale por 10 minutos e só pode ser usado uma vez. Nunca peça nem passe este código para outra pessoa: a equipe do ${APP_NAME} nunca vai pedir.` },
      { kind: "note", text: "Se não foi você que pediu, ignore este e-mail. Ninguém entra na sua conta sem o código." },
    ],
    FOOTER,
  );
}

export function verificationEmail(name: string, url: string): RenderedEmail {
  return render(
    `Confirme seu e-mail no ${APP_NAME}`,
    "Confirme seu endereço para ativar a conta. O link vale por 24 horas.",
    `Oi, ${firstName(name)}! Falta só confirmar seu e-mail`,
    [
      { kind: "p", text: "Para ativar sua conta e proteger seus dados, confirme que este endereço é seu." },
      { kind: "button", label: "Confirmar e-mail", url },
      { kind: "note", text: `O link vale por 24 horas. Se você não criou uma conta no ${APP_NAME}, ignore este e-mail: nada será feito.` },
    ],
    FOOTER,
  );
}

export function passwordResetEmail(name: string, url: string): RenderedEmail {
  return render(
    `Crie uma nova senha para o ${APP_NAME}`,
    "Use o link em até 1 hora para criar uma nova senha.",
    `${firstName(name)}, vamos criar uma nova senha`,
    [
      { kind: "p", text: "Recebemos um pedido para redefinir a senha da sua conta." },
      { kind: "button", label: "Criar nova senha", url },
      { kind: "note", text: "O link vale por 1 hora e só pode ser usado uma vez. Se você não pediu, ignore este e-mail: sua senha atual continua valendo." },
    ],
    FOOTER,
  );
}

export function passwordChangedEmail(name: string, when: string, resetUrl: string): RenderedEmail {
  return render(
    "Sua senha foi alterada",
    `A senha da sua conta foi alterada em ${when}.`,
    `${firstName(name)}, sua senha foi alterada`,
    [
      { kind: "p", text: `A senha da sua conta no ${APP_NAME} foi alterada em ${when}. Por segurança, os outros aparelhos foram desconectados.` },
      { kind: "p", text: "Foi você? Então está tudo certo." },
      { kind: "button", label: "Não fui eu: criar nova senha", url: resetUrl },
    ],
    FOOTER,
  );
}

/** Código para confirmar uma mudança delicada (criar a senha, excluir a conta) numa conta sem senha. */
export function confirmationCodeEmail(code: string, url: string): RenderedEmail {
  return render(
    `${code} é o código para confirmar a mudança na sua conta`,
    "Use este código para criar uma senha ou excluir a conta. Ele vale por 10 minutos.",
    "Confirme que é você",
    [
      { kind: "p", text: `Digite este código em Ajustes para criar uma senha ou excluir a sua conta no ${APP_NAME}:` },
      { kind: "code", code },
      { kind: "small", text: `Ele vale por 10 minutos, só pode ser usado uma vez e não serve para entrar na conta. A equipe do ${APP_NAME} nunca vai pedir este código.` },
      { kind: "note", text: "Não foi você? Alguém está usando a sua conta em um aparelho. Entre em Ajustes › Segurança e toque em “Sair de todos os aparelhos”." },
      { kind: "button", label: "Ver aparelhos conectados", url },
    ],
    FOOTER,
  );
}

/** Aviso de mudança no acesso à conta (para a pessoa) ou ao painel (para os administradores). */
export function accessNoticeEmail(o: { subject: string; did: string; when: string; device: string; button: { label: string; url: string }; ifNot: string }): RenderedEmail {
  return render(
    o.subject,
    `${o.did} em ${o.when}.`,
    o.subject,
    [
      { kind: "p", text: `${o.did} em ${o.when}, em ${o.device}.` },
      { kind: "p", text: "Foi você ou alguém que você conhece? Então está tudo certo." },
      { kind: "button", ...o.button },
      { kind: "note", text: o.ifNot },
    ],
    FOOTER,
  );
}

export function guardianEmail(teenName: string, url: string): RenderedEmail {
  const teen = firstName(teenName);
  return render(
    `${teen} quer usar o ${APP_NAME} — confirme sua autorização`,
    `${teen} pediu sua autorização para usar o ${APP_NAME}. O link vale por 7 dias.`,
    `Autorização para ${teen} usar o ${APP_NAME}`,
    [
      {
        kind: "p",
        text: `${teen} informou que é menor de 18 anos e indicou este e-mail como o do pai, mãe ou responsável legal. O ${APP_NAME} é um app gratuito para organizar rotina, treinos, alimentação, sono, hidratação e hábitos.`,
      },
      {
        kind: "p",
        text: "Para menores de idade, o app não oferece metas de emagrecimento, dietas restritivas nem contagem de calorias, e não envia dados ao assistente de inteligência artificial externo.",
      },
      { kind: "button", label: "Ver detalhes e responder", url },
      { kind: "note", text: "O link vale por 7 dias. Se você não conhece quem fez o pedido, basta responder “Não autorizo” na página: a conta é excluída." },
    ],
    FOOTER,
  );
}

/** Convite para o painel da família (supervisão parental), enviado ao e-mail do responsável. */
export function familyInviteEmail(teenName: string, url: string, invitedBy?: string): RenderedEmail {
  const teen = firstName(teenName);
  const who = invitedBy
    ? `${firstName(invitedBy)}, que já acompanha a conta de ${teen}, convidou você como responsável.`
    : `${teen} indicou este e-mail como o do pai, mãe ou responsável legal.`;
  return render(
    `Acompanhe a conta de ${teen} no ${APP_NAME}`,
    `Crie seu acesso ao painel da família para acompanhar a conta de ${teen}. O link vale por 7 dias.`,
    `Painel da família: acompanhe ${teen}`,
    [
      {
        kind: "p",
        text: `${who} No painel da família você define as permissões da conta (compartilhar com profissionais, Google Agenda e compras), vê o tempo de uso por dia, revoga acessos e pode pedir a exclusão da conta e dos dados.`,
      },
      {
        kind: "p",
        text: `Para respeitar a privacidade de ${teen}, o painel não mostra conversas, diário, refeições, treinos nem sono.`,
      },
      { kind: "button", label: "Abrir o painel da família", url },
      { kind: "note", text: "O link vale por 7 dias e só funciona com uma conta deste mesmo e-mail. Se você não conhece quem fez o pedido, ignore esta mensagem." },
    ],
    FOOTER,
  );
}

export function testEmail(name: string, panelUrl: string): RenderedEmail {
  return render(
    `Teste de envio do ${APP_NAME}`,
    "Se você recebeu esta mensagem, o envio de e-mails do app está funcionando.",
    `${firstName(name)}, o envio de e-mails está funcionando`,
    [
      { kind: "p", text: `Esta é uma mensagem de teste pedida no painel administrativo do ${APP_NAME}. Ela passou pelo mesmo caminho dos e-mails de confirmação, nova senha e autorização do responsável.` },
      { kind: "button", label: "Abrir o painel de e-mails", url: panelUrl },
      { kind: "note", text: "Se ela caiu no spam, marque como “não é spam”: isso ajuda os próximos e-mails do app a chegarem na caixa de entrada." },
    ],
    FOOTER,
  );
}
