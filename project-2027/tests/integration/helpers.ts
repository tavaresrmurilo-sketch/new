import { expect } from "vitest";
import { completeSignupAction, requestCodeAction, verifyCodeAction } from "@/app/(auth)/acesso-actions";
import { loginAction, registerAction } from "@/app/(auth)/actions";
import { completeOnboarding } from "@/app/onboarding/actions";
import { sendVerification } from "@/lib/auth/account-email";
import { hashPassword } from "@/lib/auth/password";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { issueFormToken } from "@/lib/auth/form-token";
import { appSecret } from "@/lib/env";
import { zonedNow } from "@/lib/dates";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { newTotpSecret } from "@/lib/auth/totp";
import { encrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { emailLog, mfaFactors, notifications, sessions, users } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { FLAGS, type FlagKey } from "@/lib/flags";
import { request } from "./request";

export const TZ = "America/Sao_Paulo";
export const today = () => zonedNow(TZ).date;

let counter = 0;
const runId = Date.now().toString(36);

// Rede IPv6 privada sorteada por arquivo de teste: eles compartilham o banco, então as redes não
// podem se repetir entre eles.
const group = () => Math.floor(Math.random() * 0x10000).toString(16);
const ipPrefix = `fd00:${group()}:${group()}`;

/** Rede diferente a cada chamada (os limites valem para o bloco /64): os testes não se misturam. */
export function freshIp(): string {
  counter += 1;
  return `${ipPrefix}:${counter.toString(16)}::1`;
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

/** Navegador limpo, sem ninguém logado. */
export function signOut(): void {
  request.cookies.clear();
  request.person = null;
}

export type TestUser = { id: string; email: string; password: string; token: string; ip: string };

/** Passa para o navegador de `user` (cookie de sessão e rede) nas próximas ações. */
export function actAs(user: TestUser): void {
  signOut();
  request.cookies.set(SESSION_COOKIE, user.token);
  request.person = user;
  request.ip = user.ip;
}

/** Outro login da mesma conta, como em outro aparelho: sessão nova, sem verificação no painel. */
export async function newSession(user: TestUser): Promise<void> {
  signOut();
  request.ip = user.ip;
  await expectRedirect(loginAction(form({ email: user.email, password: user.password })), /\/(hoje|admin|onboarding)/);
  user.token = request.cookies.get(SESSION_COOKIE)!;
  request.person = user;
}

/** Cadastro pela ação real (com todas as barreiras); devolve a conta com a sessão criada. */
export async function register(overrides: SignupInput = {}, ip = freshIp()): Promise<TestUser> {
  signOut();
  request.ip = ip;
  const fd = signupForm(overrides);
  await expectRedirect(registerAction(fd), "/onboarding");
  const token = request.cookies.get(SESSION_COOKIE);
  expect(token, "o cadastro deve criar a sessão").toBeTruthy();
  const email = String(fd.get("email")).toLowerCase();
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return { id: row!.id, email, password: String(fd.get("password")), token: token!, ip };
}

/** Código mais recente que o app mandou para um endereço de teste. */
export async function lastCode(to: string): Promise<string> {
  const [row] = await db
    .select({ body: emailLog.testBody })
    .from(emailLog)
    .where(and(eq(emailLog.testTo, to.toLowerCase()), inArray(emailLog.kind, ["codigo", "codigo_novo"])))
    .orderBy(desc(emailLog.id))
    .limit(1);
  const code = /Código: (\d{6})/.exec((JSON.parse(row?.body ?? "{}") as { text?: string }).text ?? "")?.[1];
  if (!code) throw new Error(`nenhum código para ${to}`);
  return code;
}

/** O formulário curto do cadastro (data de nascimento e aceites). */
export const shortSignupForm = (values: SignupInput = {}) =>
  form({ via: "codigo", birthDate: birthDateForAge(30), acceptTerms: "on", healthConsent: "on", timezone: TZ, ...values });

/** Cadastro de hoje: o código enviado ao e-mail e o formulário curto (o envio precisa estar ativo). */
export async function signupByCode(email = uniqueEmail(), values: SignupInput = {}): Promise<TestUser> {
  signOut();
  const ip = freshIp();
  request.ip = ip;
  expect(await requestCodeAction(form({ email, formToken: formToken(), website: "" }))).toMatchObject({ ok: true });
  await expectRedirect(verifyCodeAction(form({ email, code: await lastCode(email) })), "/cadastro/concluir");
  await expectRedirect(completeSignupAction(shortSignupForm(values)), "/hoje?bemvindo=1");
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return { id: row!.id, email, password: "", token: request.cookies.get(SESSION_COOKIE)!, ip };
}

/**
 * Cadastro com senha de antes do código por e-mail: espera a confirmação do endereço (com o link já
 * enviado, se o envio estiver ativo) e nunca foi usado. O app não cria mais contas assim, mas ainda
 * podem existir algumas.
 */
export async function oldPendingSignup(values: Partial<typeof users.$inferInsert> = {}): Promise<{ id: string; email: string; password: string }> {
  signOut();
  request.ip = freshIp();
  const password = "senha-forte-2027";
  const now = new Date();
  const [row] = await db
    .insert(users)
    .values({
      name: "Pessoa Teste",
      email: uniqueEmail(),
      passwordHash: await hashPassword(password),
      verificationRequired: true,
      birthDate: birthDateForAge(30),
      termsAcceptedAt: now,
      healthConsentAt: now,
      ...values,
    })
    .returning();
  if (emailAvailable()) expect(await sendVerification(row!)).toMatchObject({ ok: true });
  return { id: row!.id, email: row!.email, password };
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
  await expectRedirect(completeOnboarding(onboardingForm(options.onboarding)), "/hoje?personalizado=1");
  return user;
}

/**
 * Tela de destino de um aviso enviado ao celular: o push leva o link da central
 * ("/notificacoes/abrir/<id>"), que marca como lido e abre a tela guardada na notificação.
 */
export async function notificationTarget(pushUrl: string | undefined): Promise<string | null> {
  const id = /^\/notificacoes\/abrir\/([0-9a-f-]{36})$/.exec(pushUrl ?? "")?.[1];
  if (!id) return null;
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

/** Abre, só dentro do teste, uma opção travada no código (ver `locked` em lib/flags). Devolve a função que trava de novo. */
export function unlockFlag(key: FlagKey): () => void {
  const flag = FLAGS[key] as { locked?: boolean };
  const before = flag.locked;
  delete flag.locked;
  return () => {
    if (before !== undefined) flag.locked = before;
  };
}

/** Dispara tudo ao mesmo tempo, com as conexões já abertas (senão os pedidos passam em fila por uma só). */
export async function burst<T>(n: number, run: (i: number) => Promise<T>): Promise<T[]> {
  await Promise.all(Array.from({ length: 10 }, () => db.execute(sql`select pg_sleep(0.05)`)));
  return Promise.all(Array.from({ length: n }, (_, i) => run(i)));
}
