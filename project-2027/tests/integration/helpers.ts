import { expect } from "vitest";
import { registerAction } from "@/app/(auth)/actions";
import { completeOnboarding } from "@/app/onboarding/actions";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { issueFormToken } from "@/lib/auth/form-token";
import { appSecret } from "@/lib/env";
import { zonedNow } from "@/lib/dates";
import { eq } from "drizzle-orm";
import { newTotpSecret } from "@/lib/auth/totp";
import { encrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { mfaFactors, sessions, users } from "@/lib/db/schema";
import { request } from "./request";

export const TZ = "America/Sao_Paulo";
export const today = () => zonedNow(TZ).date;

let counter = 0;
const runId = Date.now().toString(36);

// Prefixo de documentação IPv6 (RFC 3849) único por processo de teste: os arquivos de teste
// compartilham o banco, então os IPs não podem se repetir entre eles.
const ipPrefix = `2001:db8:${process.pid.toString(16)}:${Math.floor(Math.random() * 0xffff).toString(16)}`;

/** IP diferente a cada chamada: os limites por IP não se misturam entre testes. */
export function freshIp(): string {
  counter += 1;
  return `${ipPrefix}::${counter.toString(16)}`;
}

export function uniqueEmail(prefix = "pessoa"): string {
  counter += 1;
  return `${prefix}.${runId}.${counter}@example.com`;
}

/** Data de nascimento de quem tem `age` anos hoje (aniversário já passou neste ano). */
export function birthDateForAge(age: number): string {
  const [y, m, d] = today().split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y - age, m - 1, d));
  date.setUTCDate(date.getUTCDate() - 10);
  return date.toISOString().slice(0, 10);
}

export function form(values: Record<string, string | string[] | undefined>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) fd.append(key, v);
  }
  return fd;
}

/** Token do formulário emitido há `ageMs` (padrão: 10 s, como uma pessoa preenchendo). */
export function formToken(ageMs = 10_000): string {
  return issueFormToken(appSecret(), "signup", Date.now() - ageMs);
}

export type SignupInput = Record<string, string | string[] | undefined>;

export function signupForm(overrides: SignupInput = {}): FormData {
  return form({
    name: "Pessoa Teste",
    email: uniqueEmail(),
    password: "senha-forte-2027",
    birthDate: birthDateForAge(30),
    acceptTerms: "on",
    healthConsent: "on",
    timezone: TZ,
    formToken: formToken(),
    website: "",
    ...overrides,
  });
}

/** Erro de redirecionamento do Next (redirect()): devolve o destino. */
export function redirectTarget(error: unknown): string | null {
  const digest = (error as { digest?: unknown } | null)?.digest;
  if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT")) return null;
  return digest.split(";")[2] ?? null;
}

/** Executa a ação e devolve para onde ela redirecionou (ou falha se não redirecionou). */
export async function expectRedirect(run: Promise<unknown>, to: string | RegExp): Promise<void> {
  let result: unknown;
  try {
    result = await run;
  } catch (error) {
    const target = redirectTarget(error);
    if (target === null) throw error;
    if (typeof to === "string") expect(target).toBe(to);
    else expect(target).toMatch(to);
    return;
  }
  throw new Error(`Esperava redirecionar para ${to}, mas a ação devolveu ${JSON.stringify(result)}`);
}

export function signOut(): void {
  request.cookies.clear();
}

export type TestUser = { id: string; email: string; password: string; token: string; ip: string };

/** Entra como `user` (cookie de sessão) nas próximas ações. */
export function actAs(user: TestUser): void {
  request.cookies.clear();
  request.cookies.set(SESSION_COOKIE, user.token);
  request.ip = user.ip;
}

/** Cadastro pela ação real (com todas as barreiras); devolve a conta com a sessão criada. */
export async function register(overrides: SignupInput = {}, ip = freshIp()): Promise<TestUser> {
  signOut();
  request.ip = ip;
  const fd = signupForm(overrides);
  await expectRedirect(registerAction(fd), "/onboarding");
  const token = request.cookies.get(SESSION_COOKIE);
  expect(token, "o cadastro deve criar a sessão").toBeTruthy();
  const { db } = await import("@/lib/db");
  const { users } = await import("@/lib/db/schema");
  const { eq } = await import("drizzle-orm");
  const email = String(fd.get("email")).toLowerCase();
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return { id: row!.id, email, password: String(fd.get("password")), token: token!, ip };
}

export function onboardingForm(overrides: SignupInput = {}): FormData {
  return form({
    name: "Pessoa Teste",
    goals: ["saude_geral", "condicionamento"],
    experienceLevel: "iniciante",
    trainingPlace: "academia",
    activities: [],
    limitations: "",
    wakeTime: "07:00",
    sleepTime: "23:00",
    gymDays: ["1", "3", "5"],
    gymTime: "18:00",
    gymDurationMin: "60",
    dietaryPattern: "onivoro",
    allergies: [],
    dislikes: "",
    likes: "",
    hydrationGoalMl: "2000",
    timezone: TZ,
    createHabits: "on",
    importTemplates: "on",
    ...overrides,
  });
}

/** Cadastro + configuração inicial completos. */
export async function createUser(options: { signup?: SignupInput; onboarding?: SignupInput } = {}): Promise<TestUser> {
  const user = await register(options.signup);
  actAs(user);
  await expectRedirect(completeOnboarding(onboardingForm(options.onboarding)), "/hoje");
  return user;
}

/**
 * Tela de destino de um aviso enviado ao celular: o push leva o link da central
 * ("/notificacoes/abrir/<id>"), que marca como lido e abre a tela guardada na notificação.
 */
export async function notificationTarget(pushUrl: string | undefined): Promise<string | null> {
  const id = /^\/notificacoes\/abrir\/([0-9a-f-]{36})$/.exec(pushUrl ?? "")?.[1];
  if (!id) return null;
  const { db } = await import("@/lib/db");
  const { notifications } = await import("@/lib/db/schema");
  const { eq } = await import("drizzle-orm");
  const [row] = await db.select({ url: notifications.url }).from(notifications).where(eq(notifications.id, id));
  return row?.url ?? null;
}

/**
 * Torna a conta administradora com a verificação em duas etapas já configurada e feita na sessão
 * atual (como depois de digitar o código do aplicativo). O fluxo real do 2FA tem testes próprios.
 */
export async function makeAdmin(user: TestUser): Promise<void> {
  await db.update(users).set({ role: "admin" }).where(eq(users.id, user.id));
  await db.insert(mfaFactors).values({ userId: user.id, secretEnc: encrypt(newTotpSecret()), confirmedAt: new Date() }).onConflictDoNothing();
  await db.update(sessions).set({ mfaVerifiedAt: new Date() }).where(eq(sessions.userId, user.id));
}
