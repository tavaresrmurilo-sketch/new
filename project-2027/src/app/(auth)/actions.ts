"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/actions";
import { isDisposableEmail } from "@/lib/auth/disposable-domains";
import { checkFormToken } from "@/lib/auth/form-token";
import { DUMMY_HASH, hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { anonymize, clientIp, isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { registrationState, signupCapReached } from "@/lib/auth/registration";
import { createSession, destroySession } from "@/lib/auth/session";
import { safeEqual } from "@/lib/crypto";
import { DEFAULT_TZ, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { appSecret, signupCode } from "@/lib/env";
import { isValidTimezone } from "@/lib/profile-defaults";
import { ADULT_AGE, ageOn, birthDateProblem } from "@/lib/profile-options";
import { checkbox, zEmail } from "@/lib/validation";

function safeNext(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/hoje";
  return next.slice(0, 300);
}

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
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    await recordAttempt(emailKey, false);
    await recordAttempt(`login-ip:${ip}`, false);
    return fail("E-mail ou senha incorretos.");
  }
  await recordAttempt(emailKey, true);
  await createSession(user.id);
  redirect(safeNext(formData.get("next")));
}

const registerSchema = z.object({
  name: z.string().trim().min(2, { error: "Informe seu nome." }).max(60, { error: "Nome muito longo." }),
  email: zEmail,
  password: z.string().max(128),
  birthDate: z.string({ error: "Informe sua data de nascimento." }).trim().max(10),
  code: z.string().trim().max(200).optional(),
  timezone: z.string().max(60).optional(),
});

/** Limites do cadastro aberto (por IP e por hora em todo o app). */
const SIGNUP_LIMITS = { failuresPerHour: 10, accountsPerDay: 8 } as const;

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
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const { name, email, password, birthDate, code } = parsed.data;
  const problem = passwordProblem(password);
  if (problem) return fail(problem);
  if (!checkbox(formData, "acceptTerms")) return fail("Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.");
  if (!checkbox(formData, "healthConsent")) {
    return fail("Para personalizar alimentação, treinos e hábitos, autorize o uso dos seus dados de saúde.");
  }

  // 3) Limites por IP e limite global.
  if (await isRateLimited(`signup-ip:${ip}`, SIGNUP_LIMITS.failuresPerHour, 60)) return fail("Muitas tentativas. Tente novamente mais tarde.");
  if (await isRateLimited(`signup-ok-ip:${ip}`, SIGNUP_LIMITS.accountsPerDay, 24 * 60, { success: true })) {
    return fail("Muitas contas foram criadas a partir desta rede hoje. Tente novamente amanhã.");
  }

  const state = registrationState();
  if (state === "closed") return fail("Novos cadastros estão temporariamente fechados.");
  if (state === "code") {
    const expected = signupCode() ?? "";
    // Sem diferenciar maiúsculas: o teclado do celular costuma pôr a primeira letra maiúscula.
    if (!code || !safeEqual(code.trim().toLowerCase(), expected.trim().toLowerCase())) {
      await recordAttempt(`signup-ip:${ip}`, false);
      return fail("Código de convite inválido.");
    }
  }
  if (await signupCapReached()) return fail("Muitos cadastros neste momento. Tente novamente em alguns minutos.");

  // 4) Idade: mínimo de 13 anos; de 13 a 17, com ciência do responsável legal.
  const tz = parsed.data.timezone && isValidTimezone(parsed.data.timezone) ? parsed.data.timezone : DEFAULT_TZ;
  const today = zonedNow(tz).date;
  const ageProblem = birthDateProblem(birthDate, today);
  if (ageProblem) return fail(ageProblem);
  const age = ageOn(birthDate, today)!;
  const minor = age < ADULT_AGE;
  if (minor && !checkbox(formData, "guardianConsent")) {
    return fail("Menores de 18 anos precisam confirmar que o responsável legal está ciente e de acordo.");
  }

  // 5) E-mail.
  if (isDisposableEmail(email)) {
    await recordAttempt(`signup-ip:${ip}`, false);
    return fail("Use um e-mail pessoal válido. E-mails temporários não são aceitos.");
  }

  const now = new Date();
  const [user] = await db
    .insert(users)
    .values({
      name,
      email,
      passwordHash: await hashPassword(password),
      birthDate,
      termsAcceptedAt: now,
      healthConsentAt: now,
      guardianConsentAt: minor ? now : null,
    })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  if (!user) {
    await recordAttempt(`signup-ip:${ip}`, false);
    return fail("Já existe uma conta com este e-mail.");
  }
  await recordAttempt(`signup-ok-ip:${ip}`, true);
  await createSession(user.id);
  redirect("/onboarding");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/entrar");
}
