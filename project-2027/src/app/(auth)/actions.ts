"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/actions";
import { DUMMY_HASH, hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { clientIp, isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { registrationState, signupNeedsCode } from "@/lib/auth/registration";
import { createSession, destroySession } from "@/lib/auth/session";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { signupCode } from "@/lib/env";
import { zEmail } from "@/lib/validation";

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

  if ((await isRateLimited(`login:${email}`, 5, 15)) || (await isRateLimited(`login-ip:${ip}`, 25, 15))) {
    return fail("Muitas tentativas. Aguarde 15 minutos e tente novamente.");
  }

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    await recordAttempt(`login:${email}`, false);
    await recordAttempt(`login-ip:${ip}`, false);
    return fail("E-mail ou senha incorretos.");
  }
  await recordAttempt(`login:${email}`, true);
  await createSession(user.id);
  redirect(safeNext(formData.get("next")));
}

const registerSchema = z.object({
  name: z.string().trim().min(2, { error: "Informe seu nome." }).max(60, { error: "Nome muito longo." }),
  email: zEmail,
  password: z.string().max(128),
  code: z.string().trim().max(200).optional(),
});

export async function registerAction(formData: FormData): Promise<ActionResult> {
  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    code: formData.get("code") ?? undefined,
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const { name, email, password, code } = parsed.data;
  const problem = passwordProblem(password);
  if (problem) return fail(problem);

  const ip = await clientIp();
  if (await isRateLimited(`signup-ip:${ip}`, 10, 60)) return fail("Muitas tentativas. Tente novamente mais tarde.");

  const state = await registrationState();
  if (state === "closed") return fail("O cadastro está fechado neste app.");
  if (signupNeedsCode(state)) {
    const expected = signupCode() ?? "";
    // Sem diferenciar maiúsculas: o teclado do celular costuma pôr a primeira letra maiúscula.
    if (!code || !safeEqual(code.trim().toLowerCase(), expected.trim().toLowerCase())) {
      await recordAttempt(`signup-ip:${ip}`, false);
      return fail("Código de convite inválido.");
    }
  }

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    await recordAttempt(`signup-ip:${ip}`, false);
    return fail("Já existe uma conta com este e-mail.");
  }

  const [user] = await db
    .insert(users)
    .values({ name, email, passwordHash: await hashPassword(password) })
    .returning({ id: users.id });
  await createSession(user.id);
  redirect("/onboarding");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/entrar");
}
