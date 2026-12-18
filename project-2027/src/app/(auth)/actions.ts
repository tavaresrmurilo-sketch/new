"use server";

import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, fail, type ActionResult } from "@/lib/actions";
import {
  type AccountSendResult,
  requestPasswordReset,
  sendExistingAccountNotice,
  sendFailureMessage,
  sendGuardianRequest,
  sendPasswordChangedNotice,
  sendVerification,
} from "@/lib/auth/account-email";
import { consumeEmailToken, issueEmailToken } from "@/lib/auth/email-tokens";
import { checkFormToken } from "@/lib/auth/form-token";
import { forgetPendingEmail, readPendingEmail, rememberPendingEmail } from "@/lib/auth/pending-email";
import { DUMMY_HASH, hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { anonymize, clientIp, isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { forgetSignupSource, referralCodeFor, signupGates, signupSource } from "@/lib/auth/signup";
import { isTestAccountEmail } from "@/lib/auth/test-accounts";
import { attachReferral, findReferrer } from "@/lib/referrals";
import { completeSignupAction } from "./acesso-actions";
import { createSession, destroySession, getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { sessions, users } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { appSecret } from "@/lib/env";
import { zEmail } from "@/lib/validation";

function safeNext(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/hoje";
  return next.slice(0, 300);
}

/* ---------------------------------- Login ---------------------------------- */

const loginSchema = z.object({
  email: zEmail,
  password: z.string().min(1, { error: "Informe a senha." }).max(128),
});

export async function loginAction(formData: FormData): Promise<ActionResult> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const { email, password } = parsed.data;
  const ip = await clientIp();
  const emailKey = `login:${anonymize(`email:${email}`)}`;

  if ((await isRateLimited(emailKey, 5, 15)) || (await isRateLimited(`login-ip:${ip}`, 25, 15))) {
    return fail("Muitas tentativas. Aguarde 15 minutos e tente novamente.");
  }

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // Mesmo sem conta, compara com um hash falso: o tempo de resposta não revela se o e-mail existe.
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.passwordSet) {
    await recordAttempt(emailKey, false);
    await recordAttempt(`login-ip:${ip}`, false);
    return fail("E-mail ou senha incorretos.");
  }
  if (user.suspendedAt) {
    await recordAttempt(emailKey, false);
    return fail("Esta conta está suspensa. Fale com o suporte pelo contato da Política de Privacidade.");
  }
  // Conta criada com a confirmação por e-mail ativa: só entra depois de confirmar o endereço.
  if (user.verificationRequired && !user.emailVerifiedAt && emailAvailable()) {
    // Senha correta: aqui já dá para dizer a verdade sobre o envio (a pessoa é a dona da conta).
    const sent = await sendVerification({ id: user.id, email: user.email, name: user.name });
    await rememberPendingEmail(user.email);
    if (sent.ok) return fail("Confirme seu e-mail para entrar: enviamos um novo link para o seu endereço (confira também o spam).");
    if (sent.reason === "rate_limited") return fail("Confirme seu e-mail para entrar: use o link do e-mail mais recente que enviamos (confira também o spam). Um novo link pode ser pedido daqui a uma hora.");
    return fail(`Confirme seu e-mail para entrar. ${sendFailureMessage(sent)}`);
  }
  await recordAttempt(emailKey, true);
  await createSession(user.id, "senha");
  redirect(safeNext(formData.get("next")));
}

/* -------------------------------- Cadastro -------------------------------- */

const registerSchema = z.object({
  name: z.string().trim().min(2, { error: "Informe seu nome." }).max(60, { error: "Nome muito longo." }),
  email: zEmail,
  password: z.string().max(128),
  birthDate: z.string({ error: "Informe sua data de nascimento." }).trim().max(10),
  code: z.string().trim().max(200).optional(),
  timezone: z.string().max(60).optional(),
  guardianEmail: z.string().trim().max(200).optional(),
});

const GENERIC_BLOCK = "Não foi possível criar a conta agora. Recarregue a página e tente novamente.";

export async function registerAction(formData: FormData): Promise<ActionResult> {
  const ip = await clientIp();

  // 1) Barreiras contra robôs antes de qualquer outra verificação: campo-isca e token do formulário.
  const honeypot = formData.get("website");
  const token = checkFormToken(appSecret(), "signup", formData.get("formToken"));
  if ((typeof honeypot === "string" && honeypot.trim() !== "") || token === "invalid" || token === "too_fast") {
    await recordAttempt(`signup-ip:${ip}`, false);
    return fail(GENERIC_BLOCK);
  }
  if (token === "expired") return fail("A página ficou aberta por muito tempo. Recarregue e tente novamente.");

  // 2) Dados do formulário.
  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    birthDate: formData.get("birthDate") ?? "",
    code: formData.get("code") ?? undefined,
    timezone: formData.get("timezone") ?? undefined,
    guardianEmail: formData.get("guardianEmail") ?? undefined,
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const { name, email, password } = parsed.data;
  const problem = passwordProblem(password);
  if (problem) return fail(problem);

  // 3) Aceites, limites, idade e e-mail.
  const gate = await signupGates(formData, { ...parsed.data, birthDate: parsed.data.birthDate }, ip);
  if (!gate.ok) return fail(gate.error);

  const now = new Date();
  const safeMode = emailAvailable();
  const referralCode = await referralCodeFor(formData);
  const referrer = await findReferrer(referralCode);
  // O hash é sempre calculado: cadastro novo e e-mail já usado levam o mesmo tempo.
  const passwordHash = await hashPassword(password);
  const [user] = await db
    .insert(users)
    .values({
      name,
      email,
      passwordHash,
      birthDate: gate.birthDate,
      termsAcceptedAt: now,
      healthConsentAt: now,
      guardianConsentAt: gate.minor ? now : null,
      guardianEmail: gate.guardianEmail,
      verificationRequired: safeMode,
      isTest: isTestAccountEmail(email),
      signupSource: referrer ? "indicacao" : await signupSource(),
    })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  if (user) {
    if (referrer) await attachReferral({ referredId: user.id, referredEmail: email, code: referralCode, ipHash: ip, isTest: isTestAccountEmail(email) });
    await forgetSignupSource();
  }

  if (safeMode) {
    // Modo protegido: a resposta é a mesma, exista ou não uma conta com este e-mail. Nos dois casos
    // sai um e-mail (link de confirmação ou aviso ao dono), então uma falha do provedor pode ser
    // mostrada sem revelar nada.
    let sent: AccountSendResult;
    if (user) {
      // Contas dos testes automáticos autenticados não entram no limite por rede (nem gastam a cota de quem usa a mesma rede).
      if (!gate.automatedTest) await recordAttempt(`signup-ok-ip:${ip}`, true);
      sent = await sendVerification({ id: user.id, email, name });
      // Se o pedido ao responsável não sair agora, o app mostra "Ver ou reenviar" depois da confirmação.
      if (gate.guardianEmail) await sendGuardianRequest({ id: user.id, name }, gate.guardianEmail);
    } else {
      sent = await sendExistingAccountNotice(email);
    }
    await rememberPendingEmail(email);
    redirect(!sent.ok && sent.reason !== "rate_limited" ? "/confirme-seu-email?envio=falhou" : "/confirme-seu-email");
  }

  // Sem envio de e-mails configurado, não há como confirmar o endereço nem avisar o dono.
  if (!user) {
    await recordAttempt(`signup-ip:${ip}`, false);
    return fail("Já existe uma conta com este e-mail.");
  }
  if (!gate.automatedTest) await recordAttempt(`signup-ok-ip:${ip}`, true);
  await createSession(user.id, "senha");
  redirect("/onboarding");
}

/** Reenvia o link da tela "confirme seu e-mail" (sem revelar se a conta existe). */
export async function resendPendingVerification(): Promise<ActionResult> {
  if (!emailAvailable()) return fail("O envio de e-mails não está disponível no momento.");
  const email = await readPendingEmail();
  if (!email) return fail("Comece o cadastro de novo para receber outro link.");
  const ip = await clientIp();
  if (await isRateLimited(`resend-ip:${ip}`, 10, 60, { success: true })) return fail("Muitos pedidos. Tente novamente mais tarde.");
  await recordAttempt(`resend-ip:${ip}`, true);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // Como no cadastro, sai um e-mail exista ou não a confirmação pendente (link novo ou aviso ao dono).
  const sent = !user ? null : !user.emailVerifiedAt ? await sendVerification({ id: user.id, email: user.email, name: user.name }) : await sendExistingAccountNotice(user.email);
  if (sent && !sent.ok && sent.reason !== "rate_limited") return fail(sendFailureMessage(sent));
  return done("Se houver um cadastro aguardando confirmação, um novo link foi enviado. Confira também o spam.");
}

/* -------------------------- Confirmação do e-mail -------------------------- */

/** Botão "Confirmar e-mail" da página do link (o link sozinho não altera nada). */
export async function confirmEmailAction(formData: FormData): Promise<ActionResult> {
  const used = await consumeEmailToken(formData.get("token"), "verificar");
  if (!used) return fail("Este link expirou ou já foi usado. Entre na sua conta para pedir outro.");
  const [user] = await db.select().from(users).where(eq(users.id, used.userId)).limit(1);
  if (!user || user.email !== used.email) return fail("Este link não vale mais para esta conta.");
  await db.update(users).set({ emailVerifiedAt: user.emailVerifiedAt ?? new Date() }).where(eq(users.id, user.id));
  await forgetPendingEmail();
  await createSession(user.id, "link");
  const profile = await getProfile(user.id);
  redirect(profile?.onboardedAt ? "/hoje?email=confirmado" : "/onboarding");
}

/* ------------------------------- Nova senha ------------------------------- */

const resetRequestSchema = z.object({ email: zEmail });

export async function requestResetAction(formData: FormData): Promise<ActionResult> {
  if (!emailAvailable()) return fail("A recuperação por e-mail não está disponível no momento.");
  const parsed = resetRequestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Informe um e-mail válido.");
  const ip = await clientIp();
  if (await isRateLimited(`reset-ip:${ip}`, 10, 60, { success: true })) return fail("Muitos pedidos. Tente novamente mais tarde.");
  await recordAttempt(`reset-ip:${ip}`, true);
  await requestPasswordReset(parsed.data.email);
  // A tela mostra o aviso fixo ("se houver uma conta..."): a resposta é igual exista ou não a conta.
  return done();
}

const resetSchema = z.object({ token: z.string().max(200), password: z.string().max(128), confirm: z.string().max(128) });

export async function resetPasswordAction(formData: FormData): Promise<ActionResult> {
  const parsed = resetSchema.safeParse({ token: formData.get("token"), password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return fail("Dados inválidos.");
  const problem = passwordProblem(parsed.data.password);
  if (problem) return fail(problem);
  if (parsed.data.password !== parsed.data.confirm) return fail("A confirmação não confere com a nova senha.");
  const used = await consumeEmailToken(parsed.data.token, "senha");
  if (!used) return fail("Este link expirou ou já foi usado. Peça um novo em “Esqueci minha senha”.");
  const [user] = await db.select().from(users).where(eq(users.id, used.userId)).limit(1);
  if (!user || user.email !== used.email) return fail("Este link não vale mais para esta conta.");
  const now = new Date();
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(parsed.data.password), passwordSet: true, passwordChangedAt: now, emailVerifiedAt: user.emailVerifiedAt ?? now })
    .where(eq(users.id, user.id));
  // Nova senha encerra todas as sessões antigas (inclusive de quem tivesse a senha anterior).
  await db.delete(sessions).where(eq(sessions.userId, user.id));
  await sendPasswordChangedNotice(user);
  await createSession(user.id, "link");
  const profile = await getProfile(user.id);
  redirect(profile?.onboardedAt ? "/hoje?senha=alterada" : "/onboarding");
}

/* ---------------------------- Cadastro pelo Google --------------------------- */

/** Conclusão do cadastro pelo Google: o mesmo formulário curto do cadastro por código. */
export async function completeGoogleSignup(formData: FormData): Promise<ActionResult> {
  formData.set("via", "google");
  return completeSignupAction(formData);
}

/* --------------------------- Autorização do responsável --------------------------- */

export async function guardianDecisionAction(formData: FormData): Promise<ActionResult<{ decision: "autorizado" | "recusado"; panelUrl?: string }>> {
  const decision = formData.get("decision");
  if (decision !== "autorizo" && decision !== "nao_autorizo") return fail("Escolha uma opção.");
  const used = await consumeEmailToken(formData.get("token"), "responsavel");
  if (!used) return fail("Este link expirou ou já foi usado.");
  const [user] = await db.select({ id: users.id, guardianEmail: users.guardianEmail }).from(users).where(eq(users.id, used.userId)).limit(1);
  if (!user || user.guardianEmail !== used.email) return fail("Este link não vale mais para esta conta.");
  if (decision === "autorizo") {
    await db.update(users).set({ guardianConfirmedAt: new Date() }).where(and(eq(users.id, user.id), isNull(users.guardianConfirmedAt)));
    // Quem usou o link enviado ao e-mail do responsável já pode criar o acesso ao painel da família.
    const { token } = await issueEmailToken(user.id, "familia", used.email);
    return done("Autorização registrada. Obrigado!", { decision: "autorizado", panelUrl: `/responsavel/vincular?token=${token}` });
  }
  // Sem autorização do responsável, a conta e todos os dados são excluídos (ON DELETE CASCADE).
  await db.delete(users).where(eq(users.id, user.id));
  return done("A conta e todos os dados foram excluídos.", { decision: "recusado" });
}

/* ---------------------------------- Sair ---------------------------------- */

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/entrar");
}
