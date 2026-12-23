"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { done, fail, type ActionResult } from "@/lib/actions";
import { sendGuardianRequest } from "@/lib/auth/account-email";
import { isDisposableEmail } from "@/lib/auth/disposable-domains";
import { checkFormToken } from "@/lib/auth/form-token";
import { GOOGLE_SIGNUP_COOKIE, openPendingSignup } from "@/lib/auth/google-login";
import { proveEmail } from "@/lib/auth/email-proof";
import { codeProblem, discardCode, emailKey, issueCode, sendProblem, verifyCode } from "@/lib/auth/login-code";
import { forgetPendingEmail, maskEmail } from "@/lib/auth/pending-email";
import { hashPassword } from "@/lib/auth/password";
import { clientIp } from "@/lib/auth/rate-limit";
import { registrationState } from "@/lib/auth/registration";
import { createSession } from "@/lib/auth/session";
import {
  createStarterProfile,
  EMAIL_SIGNUP_COOKIE,
  forgetSignupSource,
  nameFromEmail,
  openEmailSignup,
  parseBody,
  referralCodeFor,
  rememberEmailSignup,
  signupGates,
  signupSource,
} from "@/lib/auth/signup";
import { isAutomatedTestSignup, isTestAccountEmail } from "@/lib/auth/test-accounts";
import { randomToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { oauthAccounts, users } from "@/lib/db/schema";
import { afterResponse } from "@/lib/after-response";
import { emailAvailable, newcomersPaused, sendEmail } from "@/lib/email/send";
import { loginCodeEmail } from "@/lib/email/templates";
import { appSecret } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { normalizeReferralCode } from "@/lib/referral-rules";
import { attachReferral, findReferrer } from "@/lib/referrals";
import { internalPath } from "@/lib/internal-path";
import { zEmail } from "@/lib/validation";

/**
 * Acesso por código enviado ao e-mail: o mesmo caminho serve para entrar e para criar conta.
 * A resposta ao pedir o código é igual exista ou não uma conta com o e-mail; depois do código
 * certo, quem já tem conta entra e quem não tem conclui o cadastro (data de nascimento, peso e
 * altura opcionais e os aceites).
 */

const GENERIC_BLOCK = "Não foi possível enviar o código agora. Recarregue a página e tente novamente.";

export type CodeRequested = { email: string; masked: string; /** Hoje o código só vai para e-mails que já têm conta. */ onlyAccounts?: boolean };

/** Passo 1: envia o código de 6 dígitos (vale 10 minutos). */
export async function requestCodeAction(formData: FormData): Promise<ActionResult<CodeRequested>> {
  if (!emailAvailable()) return fail("O acesso por código não está disponível no momento. Entre com o Google ou com a sua senha.");
  const ip = await clientIp();
  const honeypot = formData.get("website");
  const token = checkFormToken(appSecret(), "signup", formData.get("formToken"));
  // Campo-isca preenchido ou página não carregada: robô. ("Rápido demais" é aceito aqui: o e-mail
  // pode vir preenchido pelo navegador; os limites por e-mail e por rede seguram abusos.)
  if ((typeof honeypot === "string" && honeypot.trim() !== "") || token === "invalid") return fail(GENERIC_BLOCK);
  if (token === "expired") return fail("A página ficou aberta por muito tempo. Recarregue e tente novamente.");
  const parsed = zEmail.safeParse(formData.get("email"));
  if (!parsed.success) return fail("Informe um e-mail válido.");
  const email = parsed.data;
  if (isDisposableEmail(email)) return fail("Use um e-mail pessoal válido. E-mails temporários não são aceitos.");

  // Testes automáticos autenticados (e-mail de teste + segredo) não esbarram no limite por rede.
  const automated = await isAutomatedTestSignup(email);
  const issued = await issueCode(emailKey(email), automated ? `teste:${randomToken(8)}` : ip);
  if (!issued.ok) return fail(sendProblem(issued));
  const [account] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  const send = () => sendEmail({ kind: account ? "codigo" : "codigo_novo", to: email, ...loginCodeEmail(issued.code) });
  // A parte do dia reservada a endereços novos acabou: o código só sai para quem já tem conta. A resposta é a
  // mesma para todos e vem antes do envio, então nem o texto nem o tempo revelam se há conta.
  if (await newcomersPaused()) {
    afterResponse("codigo-de-acesso", send);
    return done(undefined, { email, masked: maskEmail(email), onlyAccounts: true });
  }
  const sent = await send();
  if (!sent.ok) {
    await discardCode(issued.id);
    return fail(
      sent.reason === "daily_limit"
        ? "O envio de códigos atingiu o limite de hoje. Entre com o Google ou com a sua senha, ou tente amanhã."
        : "Não foi possível enviar o código agora. Tente novamente em alguns minutos.",
    );
  }
  return done(undefined, { email, masked: maskEmail(email) });
}

/** Passo 2: confere o código. Conta existente entra; e-mail novo segue para concluir o cadastro. */
export async function verifyCodeAction(formData: FormData): Promise<ActionResult> {
  const parsed = zEmail.safeParse(formData.get("email"));
  if (!parsed.success) return fail("Informe o e-mail de novo.");
  const email = parsed.data;
  const result = await verifyCode(emailKey(email), formData.get("code"), await clientIp());
  if (!result.ok) return fail(codeProblem(result));

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (user) {
    if (user.suspendedAt) return fail("Esta conta está suspensa. Fale com o suporte pelo contato da Política de Privacidade.");
    // O código prova que a pessoa controla o e-mail: a conta fica confirmada (ver email-proof.ts).
    const proof = await proveEmail(user);
    await forgetPendingEmail();
    if (proof !== "recomecar") {
      await createSession(user.id, "codigo");
      redirect(proof === "acesso_renovado" ? "/hoje?acesso=renovado" : (internalPath(formData.get("next")) ?? "/hoje"));
    }
  }

  // E-mail sem conta: depois do código, já dá para dizer a verdade (é o dono do e-mail).
  if (registrationState() === "closed" || !(await isEnabled("cadastro"))) return fail("Não há conta com este e-mail, e novos cadastros estão temporariamente fechados.");
  const referral = normalizeReferralCode(formData.get("referralCode"));
  await rememberEmailSignup({ email, referralCode: referral });
  redirect("/cadastro/concluir");
}

/**
 * Passo 3 (só para quem é novo): data de nascimento, peso e altura opcionais, aceites e, de 13 a
 * 17 anos, o e-mail e a ciência do responsável. Serve ao cadastro por código e ao pelo Google.
 */
export async function completeSignupAction(formData: FormData): Promise<ActionResult> {
  const jar = await cookies();
  const via = formData.get("via") === "google" ? "google" : "codigo";
  const google = via === "google" ? openPendingSignup(jar.get(GOOGLE_SIGNUP_COOKIE)?.value) : null;
  const pending = via === "codigo" ? openEmailSignup(jar.get(EMAIL_SIGNUP_COOKIE)?.value) : null;
  const email = google?.email ?? pending?.email;
  if (!email) return fail("O tempo para concluir o cadastro acabou. Comece de novo.");

  // O e-mail já foi provado (código ou Google); os limites por rede e o teto geral seguem valendo.
  const ip = await clientIp();
  const body = parseBody(formData.get("weightKg"), formData.get("heightCm"));
  if ("error" in body) return fail(body.error);
  const timezone = typeof formData.get("timezone") === "string" ? String(formData.get("timezone")).slice(0, 60) : undefined;
  const gate = await signupGates(
    formData,
    {
      email,
      birthDate: String(formData.get("birthDate") ?? "").trim().slice(0, 10),
      code: typeof formData.get("code") === "string" ? String(formData.get("code")).slice(0, 200) : undefined,
      timezone,
      guardianEmail: typeof formData.get("guardianEmail") === "string" ? String(formData.get("guardianEmail")).slice(0, 200) : undefined,
    },
    ip,
  );
  if (!gate.ok) return fail(gate.error);

  const now = new Date();
  const referralCode = await referralCodeFor(formData, pending?.referralCode);
  const referrer = await findReferrer(referralCode);
  const name = google?.name?.trim() || nameFromEmail(email);
  const [user] = await db
    .insert(users)
    .values({
      name,
      email,
      // Conta sem senha: o acesso é pelo código (ou Google). Uma senha pode ser criada em Ajustes.
      passwordHash: await hashPassword(randomToken(32)),
      passwordSet: false,
      emailVerifiedAt: now,
      isTest: isTestAccountEmail(email),
      signupSource: referrer ? "indicacao" : await signupSource(),
      birthDate: gate.birthDate,
      termsAcceptedAt: now,
      healthConsentAt: now,
      guardianConsentAt: gate.minor ? now : null,
      guardianEmail: gate.guardianEmail,
    })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  if (!user) return fail("Este e-mail já tem uma conta. Entre com o código ou com o Google.");

  await createStarterProfile(user.id, { birthDate: gate.birthDate, timezone, body });
  if (google) await db.insert(oauthAccounts).values({ userId: user.id, provider: "google", subject: google.sub, email, lastLoginAt: now }).onConflictDoNothing();
  if (gate.guardianEmail) await sendGuardianRequest({ id: user.id, name }, gate.guardianEmail);
  if (referrer) await attachReferral({ referredId: user.id, referredEmail: email, code: referralCode, ipHash: ip, isTest: isTestAccountEmail(email) });
  jar.delete(GOOGLE_SIGNUP_COOKIE);
  jar.delete(EMAIL_SIGNUP_COOKIE);
  await forgetSignupSource();
  await createSession(user.id, google ? "google" : "codigo");
  redirect("/hoje?bemvindo=1");
}
