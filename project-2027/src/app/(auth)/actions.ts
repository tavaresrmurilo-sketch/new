"use server";

import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, fail, type ActionResult } from "@/lib/actions";
import { afterResponse } from "@/lib/after-response";
import { requestPasswordReset, sendFailureMessage, sendPasswordChangedNotice, sendVerification } from "@/lib/auth/account-email";
import { accountOpenHere, confirmationNeedsLogin, discardUnusedSignup, endForeignAccess, proveEmail } from "@/lib/auth/email-proof";
import { consumeEmailToken, issueEmailToken, peekEmailToken } from "@/lib/auth/email-tokens";
import { checkFormToken } from "@/lib/auth/form-token";
import { forgetPendingEmail, rememberPendingEmail } from "@/lib/auth/pending-email";
import { DUMMY_HASH, hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { anonymize, clientIp, startAttempt, takeSlot } from "@/lib/auth/rate-limit";
import { countSignupFailure, forgetSignupSource, referralCodeFor, rememberEmailSignup, signupGates, signupSource } from "@/lib/auth/signup";
import { isTestAccountEmail } from "@/lib/auth/test-accounts";
import { attachReferral, findReferrer } from "@/lib/referrals";
import { completeSignupAction } from "./acesso-actions";
import { createSession, destroySession, getProfile, getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { appSecret } from "@/lib/env";
import { internalPath } from "@/lib/internal-path";
import { zEmail } from "@/lib/validation";

/* ---------------------------------- Login ---------------------------------- */

const loginSchema = z.object({
  email: zEmail,
  password: z.string().min(1, { error: "Informe a senha." }).max(128),
});

export async function loginAction(formData: FormData): Promise<ActionResult> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const { email, password } = parsed.data;
  const attempt = await startAttempt([
    { key: `login:${anonymize(`email:${email}`)}`, limit: 5, minutes: 15 },
    { key: `login-ip:${await clientIp()}`, limit: 25, minutes: 15 },
  ]);
  if (!attempt) return fail("Muitas tentativas. Aguarde 15 minutos e tente novamente.");

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // Mesmo sem conta, compara com um hash falso: o tempo de resposta não revela se o e-mail existe.
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.passwordSet) return fail("E-mail ou senha incorretos.");
  await attempt.succeeded();
  if (user.suspendedAt) return fail("Esta conta está suspensa. Fale com o suporte pelo contato da Política de Privacidade.");
  // Conta criada com a confirmação por e-mail ativa: só entra depois de confirmar o endereço.
  if (user.verificationRequired && !user.emailVerifiedAt && emailAvailable()) {
    // Senha correta: aqui já dá para dizer a verdade sobre o envio (a pessoa é a dona da conta).
    const sent = await sendVerification({ id: user.id, email: user.email, name: user.name });
    await rememberPendingEmail(user.email);
    if (sent.ok) return fail("Confirme seu e-mail para entrar: enviamos um novo link para o seu endereço (confira também o spam).");
    if (sent.reason === "rate_limited") return fail("Confirme seu e-mail para entrar: use o link do e-mail mais recente que enviamos (confira também o spam). Um novo link pode ser pedido daqui a uma hora.");
    return fail(`Confirme seu e-mail para entrar. ${sendFailureMessage(sent)}`);
  }
  await createSession(user.id, "senha");
  redirect(internalPath(formData.get("next")) ?? "/hoje");
}

/* ------------------ Cadastro com senha (servidor sem e-mail) ------------------ */

const registerSchema = z.object({
  name: z.string().trim().min(2, { error: "Informe seu nome." }).max(60, { error: "Nome muito longo." }),
  email: zEmail,
  password: z.string().max(128),
  birthDate: z.string({ error: "Informe sua data de nascimento." }).trim().max(10),
  code: z.string().trim().max(200).optional(),
  timezone: z.string().max(60).optional(),
});

const GENERIC_BLOCK = "Não foi possível criar a conta agora. Recarregue a página e tente novamente.";

/**
 * Só existe quando o servidor não consegue enviar e-mails. Com o envio ativo, toda conta nasce com o
 * e-mail já provado (código ou Google): ninguém deixa uma conta pronta com o e-mail de outra pessoa.
 */
export async function registerAction(formData: FormData): Promise<ActionResult> {
  if (emailAvailable()) return fail("Recarregue a página para criar a conta com o código enviado ao seu e-mail.");
  const ip = await clientIp();

  // 1) Barreiras contra robôs antes de qualquer outra verificação: campo-isca e token do formulário.
  const honeypot = formData.get("website");
  const token = checkFormToken(appSecret(), "signup", formData.get("formToken"));
  if ((typeof honeypot === "string" && honeypot.trim() !== "") || token === "invalid" || token === "too_fast") {
    await countSignupFailure(ip);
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
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const { name, email, password } = parsed.data;
  const problem = passwordProblem(password);
  if (problem) return fail(problem);

  // 3) Aceites, limites, idade e e-mail.
  const gate = await signupGates(formData, parsed.data, ip);
  if (!gate.ok) return fail(gate.error);

  const now = new Date();
  const referralCode = await referralCodeFor(formData);
  const referrer = await findReferrer(referralCode);
  const [user] = await db
    .insert(users)
    .values({
      name,
      email,
      passwordHash: await hashPassword(password),
      birthDate: gate.birthDate,
      termsAcceptedAt: now,
      healthConsentAt: now,
      guardianConsentAt: gate.minor ? now : null,
      isTest: isTestAccountEmail(email),
      signupSource: referrer ? "indicacao" : await signupSource(),
    })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  // Sem envio de e-mails, não há como confirmar o endereço nem avisar o dono.
  if (!user) {
    await countSignupFailure(ip);
    return fail("Já existe uma conta com este e-mail.");
  }
  if (referrer) await attachReferral({ referredId: user.id, referredEmail: email, code: referralCode, ipHash: ip, isTest: isTestAccountEmail(email) });
  await forgetSignupSource();
  await createSession(user.id, "senha");
  redirect("/onboarding");
}

/* -------------------------- Confirmação do e-mail -------------------------- */

/** Botão "Confirmar e-mail" da página do link (o link sozinho não altera nada). */
export async function confirmEmailAction(formData: FormData): Promise<ActionResult> {
  const token = formData.get("token");
  const link = await peekEmailToken(token, "verificar");
  const expired = "Este link expirou ou já foi usado. Entre na sua conta para pedir outro.";
  if (!link) return fail(expired);
  const [user] = await db.select().from(users).where(eq(users.id, link.userId)).limit(1);
  if (!user || user.email !== link.email) return fail("Este link não vale mais para esta conta.");
  if (user.suspendedAt) return fail("Esta conta está suspensa. Fale com o suporte pelo contato da Política de Privacidade.");
  // Conta em uso: quem confirma precisa mostrar que a conta é sua, entrando nela neste navegador.
  if (await confirmationNeedsLogin(user)) return fail("Entre na sua conta neste navegador e abra o link de novo.");
  if (!(await consumeEmailToken(token, "verificar"))) return fail(expired);
  const proof = await proveEmail(user);
  if (proof === "recomecar") {
    await rememberEmailSignup({ email: user.email, referralCode: null });
    redirect("/cadastro/concluir");
  }
  await forgetPendingEmail();
  if ((await getSession())?.user.id !== user.id) await createSession(user.id, "link");
  const profile = await getProfile(user.id);
  redirect(!profile?.onboardedAt ? "/onboarding" : proof === "acesso_renovado" ? "/hoje?acesso=renovado" : "/hoje?email=confirmado");
}

/* ------------------------------- Nova senha ------------------------------- */

const resetRequestSchema = z.object({ email: zEmail });

export async function requestResetAction(formData: FormData): Promise<ActionResult> {
  if (!emailAvailable()) return fail("A recuperação por e-mail não está disponível no momento.");
  const parsed = resetRequestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Informe um e-mail válido.");
  if (!(await takeSlot(`reset-ip:${await clientIp()}`, 10, 60))) return fail("Muitos pedidos. Tente novamente mais tarde.");
  // A tela mostra o aviso fixo ("se houver uma conta..."). O envio fica para depois da resposta: nem o
  // texto nem o tempo dizem se a conta existe.
  afterResponse("nova-senha", () => requestPasswordReset(parsed.data.email));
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
  if (user.suspendedAt) return fail("Esta conta está suspensa. Fale com o suporte pelo contato da Política de Privacidade.");
  // Cadastro que outra pessoa pode ter deixado pronto com este e-mail: a dona do e-mail faz o próprio.
  if (!user.emailVerifiedAt && !(await accountOpenHere(user)) && (await discardUnusedSignup(user.id))) {
    await rememberEmailSignup({ email: user.email, referralCode: null });
    redirect("/cadastro/concluir");
  }
  const now = new Date();
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(parsed.data.password), passwordSet: true, passwordChangedAt: now, emailVerifiedAt: user.emailVerifiedAt ?? now })
    .where(eq(users.id, user.id));
  // Nova senha encerra tudo o que dava acesso antes: as sessões e o Google de outro e-mail.
  await endForeignAccess(user);
  await forgetPendingEmail();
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
