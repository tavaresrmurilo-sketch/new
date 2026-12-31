import "server-only";
import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { isDisposableEmail } from "@/lib/auth/disposable-domains";
import { overLimit, startAttempt, takeSlot } from "@/lib/auth/rate-limit";
import { registrationState, signupCapReached } from "@/lib/auth/registration";
import { isAutomatedTestSignup } from "@/lib/auth/test-accounts";
import { decrypt, encrypt, safeEqual } from "@/lib/crypto";
import { DEFAULT_TZ, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { profiles } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { signupCode } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { bodyColumns, bodyOf } from "@/lib/health-numbers";
import { normalizeSource, SOURCE_COOKIE } from "@/lib/landing/source";
import { DEFAULT_MEAL_TIMES } from "@/lib/nutrition/slots";
import { DEFAULT_NOTIFICATION_PREFS, isValidTimezone } from "@/lib/profile-defaults";
import { ADULT_AGE, ageOn, birthDateProblem } from "@/lib/profile-options";
import { bornRenamed } from "@/lib/rename-notice";
import { type BodyInput, starterWaterGoal } from "./signup-rules";

export { nameFromEmail, parseBody, starterWaterGoal, type BodyInput } from "./signup-rules";
import { REFERRAL_COOKIE } from "@/lib/referrals";
import { checkbox, zEmail } from "@/lib/validation";

/**
 * Regras do cadastro, compartilhadas pelo cadastro por código, pelo Google e pelo cadastro com
 * senha (servidor sem e-mail): aceites, limites por rede e geral, convite (se ativo), idade
 * mínima, autorização do responsável e e-mails temporários.
 */

const SIGNUP_LIMITS = { failuresPerHour: 10, accountsPerDay: 8 } as const;
const failures = (ip: string) => [{ key: `signup-ip:${ip}`, limit: SIGNUP_LIMITS.failuresPerHour, minutes: 60 }];

/** Erros típicos de abuso (robô, convite adivinhado, e-mail temporário) contam por rede. */
export async function countSignupFailure(ip: string): Promise<void> {
  await startAttempt(failures(ip));
}

export type SignupGate =
  | { ok: false; error: string }
  | { ok: true; birthDate: string; minor: boolean; guardianEmail: string | null };

export async function signupGates(
  formData: FormData,
  input: { email: string; birthDate: string; code?: string; timezone?: string; guardianEmail?: string },
  ip: string,
): Promise<SignupGate> {
  if (!checkbox(formData, "acceptTerms")) return { ok: false, error: "Para criar a conta, aceite os Termos de Uso e a Política de Privacidade." };
  if (!checkbox(formData, "healthConsent")) {
    return { ok: false, error: "Para personalizar alimentação, treinos e hábitos, autorize o uso dos seus dados de saúde." };
  }
  // Testes automáticos autenticados (ver test-accounts) não esbarram no limite por rede.
  const automatedTest = await isAutomatedTestSignup(input.email);
  if (!automatedTest && (await overLimit(db, failures(ip), false))) return { ok: false, error: "Muitas tentativas. Tente novamente mais tarde." };
  const state = registrationState();
  if (state === "closed" || !(await isEnabled("cadastro"))) return { ok: false, error: "Novos cadastros estão temporariamente fechados." };
  if (state === "code") {
    const expected = signupCode() ?? "";
    const attempt = await startAttempt(failures(ip));
    if (!attempt) return { ok: false, error: "Muitas tentativas. Tente novamente mais tarde." };
    // Sem diferenciar maiúsculas: o teclado do celular costuma pôr a primeira letra maiúscula.
    if (!input.code || !safeEqual(input.code.trim().toLowerCase(), expected.trim().toLowerCase())) return { ok: false, error: "Código de convite inválido." };
    await attempt.cancel();
  }
  if (await signupCapReached()) return { ok: false, error: "Muitos cadastros neste momento. Tente novamente em alguns minutos." };

  // Idade: mínimo de 13 anos; de 13 a 17, com ciência e autorização do responsável legal.
  const tz = input.timezone && isValidTimezone(input.timezone) ? input.timezone : DEFAULT_TZ;
  const today = zonedNow(tz).date;
  const ageProblem = birthDateProblem(input.birthDate, today);
  if (ageProblem) return { ok: false, error: ageProblem };
  const minor = ageOn(input.birthDate, today)! < ADULT_AGE;
  if (minor && !checkbox(formData, "guardianConsent")) {
    return { ok: false, error: "Menores de 18 anos precisam confirmar que o responsável legal está ciente e de acordo." };
  }
  let guardianEmail: string | null = null;
  if (minor && emailAvailable()) {
    // Com o envio de e-mails ativo, o responsável confirma a autorização pelo link enviado a ele.
    const parsed = zEmail.safeParse(input.guardianEmail ?? "");
    if (!parsed.success) return { ok: false, error: "Informe o e-mail do seu pai, mãe ou responsável legal." };
    if (parsed.data === input.email) return { ok: false, error: "O e-mail do responsável precisa ser diferente do seu." };
    if (isDisposableEmail(parsed.data)) return { ok: false, error: "Use um e-mail válido do responsável. E-mails temporários não são aceitos." };
    guardianEmail = parsed.data;
  }

  if (isDisposableEmail(input.email)) {
    await countSignupFailure(ip);
    return { ok: false, error: "Use um e-mail pessoal válido. E-mails temporários não são aceitos." };
  }
  // Por último, com tudo certo: usa uma das vagas de contas novas desta rede.
  if (!automatedTest && !(await takeSlot(`signup-ok-ip:${ip}`, SIGNUP_LIMITS.accountsPerDay, 24 * 60))) {
    return { ok: false, error: "Muitas contas foram criadas a partir desta rede hoje. Tente novamente amanhã." };
  }
  return { ok: true, birthDate: input.birthDate, minor, guardianEmail };
}

/** Origem do cadastro (só a categoria: google, instagram, indicação...), do cookie da página inicial. */
export async function signupSource(): Promise<string | null> {
  return normalizeSource((await cookies()).get(SOURCE_COOKIE)?.value);
}

export async function forgetSignupSource(): Promise<void> {
  const jar = await cookies();
  jar.delete(SOURCE_COOKIE);
  jar.delete(REFERRAL_COOKIE);
}

/** Código de indicação: o digitado, o guardado no cadastro pendente ou o do link de convite. */
export async function referralCodeFor(formData: FormData, pending?: string | null): Promise<string | null> {
  const typed = formData.get("referralCode");
  if (typeof typed === "string" && typed.trim()) return typed;
  if (pending) return pending;
  return (await cookies()).get(REFERRAL_COOKIE)?.value ?? null;
}

/* ------------------------- Cadastro pendente (código) ------------------------- */

/** E-mail já confirmado pelo código, à espera da data de nascimento e dos aceites (30 minutos). */
export const EMAIL_SIGNUP_COOKIE = "p27_signup_email";
const EMAIL_SIGNUP_TTL_MS = 30 * 60_000;

export type EmailSignup = { email: string; referralCode: string | null };

export function sealEmailSignup(data: EmailSignup, now = Date.now()): string {
  return encrypt(JSON.stringify({ ...data, exp: now + EMAIL_SIGNUP_TTL_MS }));
}

export function openEmailSignup(value: string | undefined, now = Date.now()): EmailSignup | null {
  if (!value || value.length > 2000) return null;
  try {
    const data = JSON.parse(decrypt(value)) as EmailSignup & { exp?: number };
    if (typeof data.exp !== "number" || data.exp < now || typeof data.email !== "string" || !data.email.includes("@")) return null;
    return { email: data.email, referralCode: typeof data.referralCode === "string" ? data.referralCode : null };
  } catch {
    return null;
  }
}

export async function rememberEmailSignup(data: EmailSignup): Promise<void> {
  (await cookies()).set(EMAIL_SIGNUP_COOKIE, sealEmailSignup(data), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: EMAIL_SIGNUP_TTL_MS / 1000,
  });
}

/**
 * Perfil inicial neutro: nada de objetivos, dietas, dias de treino ou atividades escolhidos pelo
 * app. A pessoa ajusta o que quiser depois, em Ajustes (ou no passo a passo opcional).
 */
export async function createStarterProfile(userId: string, opts: { birthDate: string; timezone?: string; body: BodyInput }): Promise<void> {
  const timezone = opts.timezone && isValidTimezone(opts.timezone) ? opts.timezone : DEFAULT_TZ;
  const today = zonedNow(timezone).date;
  const age = ageOn(opts.birthDate, today);
  const now = new Date();
  // Conta que já tinha perfil: mantém o que existe (e o início da jornada); só completa.
  const [current] = await db.select({ weightKg: profiles.weightKg, heightCm: profiles.heightCm, body: profiles.body }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  const kept = current ? bodyOf(userId, current) : null;
  const body = bodyColumns(userId, { weightKg: opts.body.weightKg ?? kept?.weightKg ?? null, heightCm: opts.body.heightCm ?? kept?.heightCm ?? null });
  await db
    .insert(profiles)
    .values({
      userId,
      timezone,
      mealTimes: DEFAULT_MEAL_TIMES,
      notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
      returnLabel: "Meu marco",
      prepStartDate: today,
      goals: [],
      gymDays: [],
      activities: [],
      hydrationGoalMl: starterWaterGoal(age, opts.body.weightKg),
      ...body,
      uiPrefs: bornRenamed(now),
      onboardedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: profiles.userId,
      set: {
        ...body,
        onboardedAt: sql`coalesce(${profiles.onboardedAt}, now())`,
        updatedAt: now,
      },
    });
}
