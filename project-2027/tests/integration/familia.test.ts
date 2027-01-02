import { and, desc, eq, isNull } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { guardianDecisionAction } from "@/app/(auth)/actions";
import { acceptFamilyInviteAction, createGuardianAccountAction } from "@/app/(auth)/responsavel/vincular/actions";
import { changePassword, createShareLink, deleteAccount, inviteGuardianToPanel, redeemCouponAction, startPremiumTrial } from "@/app/(app)/ajustes/actions";
import { setUserSuspended } from "@/app/admin/actions";
import { GET as exportRoute } from "@/app/api/export/route";
import { GET as googleConnect } from "@/app/api/google/connect/route";
import { POST as usageRoute } from "@/app/api/uso/route";
import {
  cancelDeletionAction,
  disconnectGoogleAction,
  endLinkAction,
  inviteCoGuardianAction,
  requestDeletionAction,
  revokeAllShareLinksAction,
  revokeShareLinkAction,
  saveTeenControlsAction,
  startUsingAppAction,
} from "@/app/familia/actions";
import { completeOnboarding, saveOnboardingProgress } from "@/app/onboarding/actions";
import { requireProfile, SESSION_COOKIE } from "@/lib/auth/session";
import { encrypt } from "@/lib/crypto";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { emailLog, emailTokens, familyEvents, featureFlags, googleAccounts, guardianLinks, journalEntries, notifications, profiles, referrals, sessions, shareLinks, teenControls, usageMinutes, users } from "@/lib/db/schema";
import {
  endLinksAtAdulthood,
  familyGate,
  isSupervised,
  linkedTeens,
  peekFamilyInvite,
  purgeScheduledDeletions,
  recordUsage,
  teenOverview,
  usageByDay,
} from "@/lib/family/service";
import { setFlag } from "@/lib/flags";
import { attachReferral, findReferrer, getOrCreateReferralCode } from "@/lib/referrals";
import { dailyCleanup } from "@/lib/reminders-runner";
import { actAs, birthDateForAge, createUser, expectRedirect, form, freshIp, makeAdmin, onboardingForm, signOut, signupByCode, today, uniqueEmail, unlockFlag, type TestUser } from "./helpers";
import { request } from "./request";

/**
 * Supervisão parental: conta própria do responsável, vínculo seguro pelo e-mail informado no
 * cadastro do adolescente, permissões (padrão protetivo), revogações, exclusão com prazo,
 * isolamento entre famílias e privacidade do adolescente. E-mails vão para a caixa de saída de
 * testes (domínios reservados); nenhuma chamada de rede sai do processo.
 */

const ENV = {
  EMAIL_PROVIDER: "brevo",
  BREVO_API_KEY: "chave-falsa-de-teste",
  EMAIL_FROM: "NEXVITA <no-reply@example.com>",
  APP_URL: "http://localhost:3000",
  GOOGLE_CLIENT_ID: "123456789-abcdef.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "segredo-de-teste-google",
  E2E_OUTBOX_SECRET: "segredo-da-caixa-de-saida-0123456789",
};
const previous: Record<string, string | undefined> = {};
let adult: TestUser;

beforeAll(async () => {
  for (const k of Object.keys(ENV)) previous[k] = process.env[k];
  Object.assign(process.env, ENV);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      throw new Error(`rede bloqueada nos testes: ${url}`);
    }),
  );
  adult = await createUserWithoutEmail();
});

afterAll(async () => {
  await db.delete(featureFlags).where(eq(featureFlags.key, "premium_resgates"));
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.unstubAllGlobals();
});

/** Sem envio de e-mail configurado (cadastro sem a etapa de confirmação, como nos outros testes). */
async function withoutEmail<T>(run: () => Promise<T>): Promise<T> {
  const saved = { provider: process.env.EMAIL_PROVIDER, key: process.env.BREVO_API_KEY };
  delete process.env.EMAIL_PROVIDER;
  delete process.env.BREVO_API_KEY;
  try {
    return await run();
  } finally {
    process.env.EMAIL_PROVIDER = saved.provider;
    process.env.BREVO_API_KEY = saved.key;
  }
}

/** Adulto comum. */
function createUserWithoutEmail(signup: Record<string, string> = {}): Promise<TestUser> {
  return withoutEmail(() => createUser({ signup }));
}

async function inbox(to: string) {
  const rows = await db.select().from(emailLog).where(eq(emailLog.testTo, to.toLowerCase())).orderBy(desc(emailLog.id));
  return rows.map((r) => ({ kind: r.kind, ...(JSON.parse(r.testBody ?? "{}") as { subject: string; text: string }) }));
}

function tokenFrom(text: string, path: string): string {
  const match = new RegExp(`${path}\\?token=([A-Za-z0-9_-]+)`).exec(text);
  if (!match) throw new Error(`link ${path} não encontrado no e-mail`);
  return match[1]!;
}

/** Adolescente de verdade: cadastro com o e-mail do responsável e configuração. */
async function signupTeen(age = 15, guardianEmail = uniqueEmail("resp")): Promise<{ teen: TestUser; guardianEmail: string }> {
  const teen = await signupByCode(uniqueEmail("bia"), { birthDate: birthDateForAge(age), guardianConsent: "on", guardianEmail });
  await expectRedirect(completeOnboarding(onboardingForm({ name: "Bia Teste Lima" })), "/hoje?personalizado=1");
  return { teen, guardianEmail };
}

/** O responsável autoriza pelo e-mail e recebe o link para criar o acesso ao painel. */
async function authorize(guardianEmail: string): Promise<string> {
  const mail = (await inbox(guardianEmail)).find((m) => m.kind === "responsavel");
  expect(mail, "o responsável recebe o pedido de autorização").toBeTruthy();
  signOut();
  const result = await guardianDecisionAction(form({ token: tokenFrom(mail!.text, "/responsavel"), decision: "autorizo" }));
  expect(result).toMatchObject({ ok: true, data: { decision: "autorizado", panelUrl: expect.stringMatching(/^\/responsavel\/vincular\?token=/) } });
  return /token=([A-Za-z0-9_-]+)/.exec(result.ok ? (result.data?.panelUrl ?? "") : "")![1]!;
}

async function createGuardian(familyToken: string, email: string, overrides: Record<string, string> = {}): Promise<TestUser> {
  signOut();
  const ip = freshIp();
  request.ip = ip;
  const password = "senha-do-responsavel-2027";
  await expectRedirect(
    createGuardianAccountAction(form({ token: familyToken, name: "Carla Responsável", password, birthDate: birthDateForAge(44), acceptTerms: "on", ...overrides })),
    "/familia",
  );
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email.toLowerCase()));
  return { id: row!.id, email: email.toLowerCase(), password, token: request.cookies.get(SESSION_COOKIE)!, ip };
}

async function family(age = 15) {
  const { teen, guardianEmail } = await signupTeen(age);
  const guardian = await createGuardian(await authorize(guardianEmail), guardianEmail);
  const [link] = await db.select().from(guardianLinks).where(and(eq(guardianLinks.teenId, teen.id), eq(guardianLinks.guardianId, guardian.id)));
  return { teen, guardian, linkId: link!.id };
}

/** Confirmação por escrito e a senha do responsável, como na tela. */
const deletionForm = (guardian: TestUser, values: Record<string, string> = {}) => form({ confirm: "EXCLUIR", password: guardian.password, ...values });

const controlsForm = (values: Record<string, string> = {}) => form({ dailyLimitMin: "", ...values });

async function teenNotices(teenId: string) {
  return db.select({ title: notifications.title, body: notifications.body, url: notifications.url }).from(notifications).where(eq(notifications.userId, teenId)).orderBy(desc(notifications.createdAt));
}

async function newShareLink(teen: TestUser, label = "Personal Rui") {
  actAs(teen);
  return createShareLink(form({ label, days: "30" }));
}

describe("vínculo seguro e conta própria do responsável", () => {
  it("a conta do responsável não cria perfil de treino pelo passo a passo do app", async () => {
    const { guardian } = await family();
    actAs(guardian);
    await expectRedirect(completeOnboarding(onboardingForm()), "/familia");
    await expectRedirect(saveOnboardingProgress(onboardingForm()), "/familia");
    expect(await db.select({ id: profiles.userId }).from(profiles).where(eq(profiles.userId, guardian.id))).toHaveLength(0);
  });

  it("fluxo completo: cadastro do adolescente → autorização por e-mail → conta do responsável → painel", async () => {
    const { teen, guardian, linkId } = await family();
    const [account] = await db.select().from(users).where(eq(users.id, guardian.id));
    expect(account).toMatchObject({ kind: "responsavel", isTest: true });
    expect(account!.emailVerifiedAt).toBeInstanceOf(Date);
    expect(account!.termsAcceptedAt).toBeInstanceOf(Date);
    const [teenRow] = await db.select().from(users).where(eq(users.id, teen.id));
    expect(teenRow!.guardianConfirmedAt).toBeInstanceOf(Date);

    // Conta de responsável não tem perfil de saúde: o app manda para o painel.
    actAs(guardian);
    await expectRedirect(requireProfile(), "/familia");
    expect(await linkedTeens(guardian.id)).toEqual([expect.objectContaining({ linkId, firstName: "Bia", age: 15 })]);
    expect(await isSupervised(teen.id)).toBe(true);
    expect(await isSupervised(adult.id)).toBe(false);

    // O adolescente é avisado de que alguém passou a acompanhar.
    expect((await teenNotices(teen.id))[0]).toMatchObject({ title: "Seu responsável começou a acompanhar a conta", url: "/ajustes#familia" });
  });

  it("o convite vale uma vez, só para o e-mail do responsável, só para adultos e no máximo para 2 responsáveis", async () => {
    const { teen, guardianEmail } = await signupTeen(14);
    const familyToken = await authorize(guardianEmail);
    expect(await peekFamilyInvite(familyToken)).toMatchObject({ teenId: teen.id, teenFirstName: "Bia", email: guardianEmail.toLowerCase() });

    // Responsável menor de idade não cria conta; senha fraca e termos não aceitos também não.
    signOut();
    request.ip = freshIp();
    expect(await createGuardianAccountAction(form({ token: familyToken, name: "Responsável", password: "senha-do-responsavel-2027", birthDate: birthDateForAge(17), acceptTerms: "on" }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/maiores de 18/),
    });
    expect(await createGuardianAccountAction(form({ token: familyToken, name: "Responsável", password: "123", birthDate: birthDateForAge(40), acceptTerms: "on" }))).toMatchObject({ ok: false });
    expect(await createGuardianAccountAction(form({ token: familyToken, name: "Responsável", password: "senha-do-responsavel-2027", birthDate: birthDateForAge(40) }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/Termos/),
    });

    // Outra conta (outro e-mail) logada não consegue usar o convite.
    actAs(adult);
    expect(await acceptFamilyInviteAction(form({ token: familyToken }))).toMatchObject({ ok: false, error: expect.stringMatching(/outro e-mail/) });
    // O próprio adolescente também não.
    actAs(teen);
    expect(await acceptFamilyInviteAction(form({ token: familyToken }))).toMatchObject({ ok: false });

    // Convite usado não vale de novo.
    const guardian = await createGuardian(familyToken, guardianEmail);
    expect(await peekFamilyInvite(familyToken)).toBeNull();
    signOut();
    expect(await createGuardianAccountAction(form({ token: familyToken, name: "Outra Pessoa", password: "senha-do-responsavel-2027", birthDate: birthDateForAge(40), acceptTerms: "on" }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/expirou ou já foi usado/),
    });

    // Com responsável vinculado, o adolescente não convida mais ninguém (nem trocando o e-mail no banco).
    actAs(teen);
    expect(await inviteGuardianToPanel()).toMatchObject({ ok: false, error: expect.stringMatching(/já acompanha/) });
    await db.update(users).set({ guardianEmail: uniqueEmail("outro") }).where(eq(users.id, teen.id));
    expect(await inviteGuardianToPanel()).toMatchObject({ ok: false, error: expect.stringMatching(/quem acompanha pode convidar/) });

    // O segundo responsável é convidado por quem já acompanha; o adolescente é avisado.
    const [link] = await db.select({ id: guardianLinks.id }).from(guardianLinks).where(eq(guardianLinks.guardianId, guardian.id));
    const second = uniqueEmail("resp2");
    actAs(guardian);
    expect(await inviteCoGuardianAction(link!.id, form({ email: teen.email }))).toMatchObject({ ok: false, error: expect.stringMatching(/não o do adolescente/) });
    expect(await inviteCoGuardianAction(link!.id, form({ email: guardian.email }))).toMatchObject({ ok: false, error: expect.stringMatching(/já acompanha/) });
    expect(await inviteCoGuardianAction(link!.id, form({ email: "alguem@mailinator.com" }))).toMatchObject({ ok: false });
    expect(await inviteCoGuardianAction(link!.id, form({ email: second }))).toMatchObject({ ok: true, message: expect.stringMatching(/Convite enviado/) });
    expect((await teenNotices(teen.id))[0]).toMatchObject({ title: "Seu responsável convidou outro responsável" });
    const invite = (await inbox(second)).find((m) => m.kind === "familia");
    expect(invite?.subject).toMatch(/Acompanhe a conta de Bia/);
    expect(invite?.text).toMatch(/Carla, que já acompanha a conta de Bia, convidou você/);
    const coToken = tokenFrom(invite!.text, "/responsavel/vincular");
    expect(await peekFamilyInvite(coToken)).toMatchObject({ teenId: teen.id, email: second, purpose: "familia_co" });
    const co = await createGuardian(coToken, second);
    expect(await linkedTeens(co.id)).toEqual([expect.objectContaining({ teenId: teen.id })]);

    // Com 2 responsáveis, ninguém convida um terceiro.
    actAs(co);
    const [coLink] = await db.select({ id: guardianLinks.id }).from(guardianLinks).where(eq(guardianLinks.guardianId, co.id));
    expect(await inviteCoGuardianAction(coLink!.id, form({ email: uniqueEmail("resp3") }))).toMatchObject({ ok: false, error: expect.stringMatching(/2 responsáveis/) });
    // E o outro responsável de outra família não convida ninguém para esta.
    actAs(adult);
    expect(await inviteCoGuardianAction(coLink!.id, form({ email: uniqueEmail("intruso") }))).toMatchObject({ ok: false, error: "Vínculo não encontrado." });
  });

  it("o convite feito por um responsável deixa de valer se ninguém mais acompanha", async () => {
    const { teen, guardian, linkId } = await family();
    const invited = uniqueEmail("convidado");
    actAs(guardian);
    expect(await inviteCoGuardianAction(linkId, form({ email: invited }))).toMatchObject({ ok: true });
    const token = tokenFrom((await inbox(invited)).find((m) => m.kind === "familia")!.text, "/responsavel/vincular");
    expect(await peekFamilyInvite(token)).toMatchObject({ teenId: teen.id });
    await expectRedirect(endLinkAction(linkId), "/familia");
    expect(await peekFamilyInvite(token)).toBeNull();
  });

  it("convite vencido ou de um e-mail que o adolescente trocou não vale", async () => {
    const { teen, guardianEmail } = await signupTeen(16);
    const familyToken = await authorize(guardianEmail);
    await db.update(users).set({ guardianEmail: uniqueEmail("novo") }).where(eq(users.id, teen.id));
    expect(await peekFamilyInvite(familyToken)).toBeNull();
    await db.update(users).set({ guardianEmail: guardianEmail.toLowerCase() }).where(eq(users.id, teen.id));
    expect(await peekFamilyInvite(familyToken)).not.toBeNull();
    await db.update(emailTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(and(eq(emailTokens.userId, teen.id), eq(emailTokens.purpose, "familia")));
    expect(await peekFamilyInvite(familyToken)).toBeNull();
  });

  it("um adulto que já tem conta com o e-mail do convite vincula a conta existente", async () => {
    const guardianEmail = uniqueEmail("pai");
    const existing = await createUserWithoutEmail({ email: guardianEmail });
    const { teen } = await signupTeen(15, guardianEmail);
    const familyToken = await authorize(guardianEmail);
    actAs(existing);
    await expectRedirect(acceptFamilyInviteAction(form({ token: familyToken })), "/familia");
    expect(await linkedTeens(existing.id)).toEqual([expect.objectContaining({ teenId: teen.id })]);
    const [row] = await db.select({ kind: users.kind }).from(users).where(eq(users.id, existing.id));
    expect(row?.kind).toBe("pessoa");
  });
});

describe("permissões: padrão protetivo para menores, liberadas só pelo responsável", () => {
  it("sem permissão: link de profissional, Google Agenda, teste e cupons ficam bloqueados; adultos não são afetados", async () => {
    const { teen } = await signupTeen(15);
    expect(await newShareLink(teen)).toMatchObject({ ok: false, error: expect.stringMatching(/autorização do seu responsável/) });

    actAs(teen);
    const res = await googleConnect(new Request("http://localhost:3000/api/google/connect", { headers: { cookie: `${SESSION_COOKIE}=${teen.token}` } }));
    expect(res.headers.get("location")).toBe("http://localhost:3000/ajustes?google=responsavel#integracoes");

    // Hoje a ativação está travada para todos. A autorização do responsável continua valendo por baixo da trava.
    actAs(teen);
    expect(await startPremiumTrial()).toEqual({ ok: false, error: "O teste gratuito ainda não está disponível." });
    const lockAgain = unlockFlag("premium_resgates");
    try {
      await setFlag("premium_resgates", true, adult.id);
      expect(await startPremiumTrial()).toMatchObject({ ok: false, error: expect.stringMatching(/autorização do seu responsável/) });
      expect(await redeemCouponAction(form({ code: "QUALQUER1" }))).toMatchObject({ ok: false, error: expect.stringMatching(/autorização do seu responsável/) });
    } finally {
      lockAgain();
    }

    expect(await newShareLink(adult)).toMatchObject({ ok: true });
    actAs(adult);
    const adultConnect = await googleConnect(new Request("http://localhost:3000/api/google/connect"));
    expect(adultConnect.headers.get("location")).toMatch(/^https:\/\/accounts\.google\.com\//);
  });

  it("o responsável libera e desliga; desligar revoga os links e desconecta o Google na hora, e o adolescente é avisado", async () => {
    const { teen, guardian, linkId } = await family();
    actAs(guardian);
    expect(await saveTeenControlsAction(linkId, controlsForm({ allowProfessionals: "on", allowGoogleCalendar: "on", allowPurchases: "on", dailyLimitMin: "90" }))).toMatchObject({ ok: true });
    expect((await teenNotices(teen.id))[0]?.body).toMatch(/liberou compartilhar com profissionais; liberou conectar o Google Agenda; liberou compras/);

    expect(await newShareLink(teen)).toMatchObject({ ok: true });
    expect((await familyGate(teen.id, "google_agenda")).ok).toBe(true);
    actAs(teen);
    // Com a autorização do responsável, a trava desta versão continua valendo.
    expect(await startPremiumTrial()).toEqual({ ok: false, error: "O teste gratuito ainda não está disponível." });
    const lockAgain = unlockFlag("premium_resgates");
    try {
      await setFlag("premium_resgates", true, adult.id);
      expect(await startPremiumTrial()).toMatchObject({ ok: true });
    } finally {
      lockAgain();
    }
    await db.insert(googleAccounts).values({ userId: teen.id, email: "agenda@example.com", refreshTokenEnc: encrypt("token-de-renovacao") });

    actAs(guardian);
    expect(await saveTeenControlsAction(linkId, controlsForm({ allowPurchases: "on", dailyLimitMin: "90" }))).toMatchObject({ ok: true });
    expect(await db.select().from(shareLinks).where(and(eq(shareLinks.userId, teen.id), isNull(shareLinks.revokedAt)))).toHaveLength(0);
    expect(await db.select().from(googleAccounts).where(eq(googleAccounts.userId, teen.id))).toHaveLength(0);
    expect((await teenNotices(teen.id))[0]?.body).toMatch(/desligou compartilhar com profissionais; desligou conectar o Google Agenda/);
    expect(await newShareLink(teen)).toMatchObject({ ok: false });

    // Aviso de tempo inválido não salva.
    actAs(guardian);
    expect(await saveTeenControlsAction(linkId, controlsForm({ dailyLimitMin: "7" }))).toMatchObject({ ok: false });
    const [controls] = await db.select().from(teenControls).where(eq(teenControls.teenId, teen.id));
    expect(controls).toMatchObject({ allowProfessionals: false, allowGoogleCalendar: false, allowPurchases: true, dailyLimitMin: 90, updatedBy: guardian.id });
  });

  it("revogar um link de profissional, todos, e desconectar o Google pelo painel", async () => {
    const { teen, guardian, linkId } = await family();
    actAs(guardian);
    await saveTeenControlsAction(linkId, controlsForm({ allowProfessionals: "on" }));
    await newShareLink(teen, "Personal Rui");
    await newShareLink(teen, "Professora Lia");
    await newShareLink(teen, "Treinador Léo");
    const links = await db.select().from(shareLinks).where(eq(shareLinks.userId, teen.id));
    actAs(guardian);
    expect(await revokeShareLinkAction(linkId, links[0]!.id)).toMatchObject({ ok: true });
    expect(await revokeShareLinkAction(linkId, links[0]!.id)).toMatchObject({ ok: false });
    expect(await revokeAllShareLinksAction(linkId)).toMatchObject({ ok: true, message: expect.stringMatching(/Todos/) });
    expect(await db.select().from(shareLinks).where(and(eq(shareLinks.userId, teen.id), isNull(shareLinks.revokedAt)))).toHaveLength(0);

    await db.insert(googleAccounts).values({ userId: teen.id, email: "agenda@example.com", refreshTokenEnc: encrypt("token") });
    expect((await teenOverview(guardian.id, linkId))?.googleConnected).toBe(true);
    expect(await disconnectGoogleAction(linkId)).toMatchObject({ ok: true });
    expect((await teenOverview(guardian.id, linkId))?.googleConnected).toBe(false);
    const actions = (await db.select({ action: familyEvents.action }).from(familyEvents).where(eq(familyEvents.teenId, teen.id))).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["vinculo_criado", "permissoes", "links_revogados", "google_desconectado"]));
  });

  it("programa de convites desligado para menores: sem código, sem recompensa para quem convidou", async () => {
    const { teen } = await signupTeen(15);
    const code = await getOrCreateReferralCode(teen.id);
    expect(await findReferrer(code)).toBeNull();

    const referrerCode = await getOrCreateReferralCode(adult.id);
    const { teen: referred } = await signupTeen(16);
    await attachReferral({ referredId: referred.id, referredEmail: referred.email, code: referrerCode, ipHash: "h", isTest: false });
    const [row] = await db.select().from(referrals).where(eq(referrals.referredId, referred.id));
    expect(row?.reason).toBe("menor_de_idade");
  });
});

describe("isolamento entre famílias", () => {
  it("o responsável de uma família não lê nem muda nada de outra", async () => {
    const a = await family();
    const b = await family(14);
    actAs(b.guardian);
    await saveTeenControlsAction(b.linkId, controlsForm({ allowProfessionals: "on" }));
    await newShareLink(b.teen, "Personal da Bia");
    const [bLink] = await db.select().from(shareLinks).where(eq(shareLinks.userId, b.teen.id));
    await db.insert(googleAccounts).values({ userId: b.teen.id, email: "agenda-b@example.com", refreshTokenEnc: encrypt("token-b") });
    const bEvents = await db.select().from(familyEvents).where(eq(familyEvents.teenId, b.teen.id));

    actAs(a.guardian);
    expect(await teenOverview(a.guardian.id, b.linkId)).toBeNull();
    const denied = { ok: false, error: "Vínculo não encontrado." };
    expect(await saveTeenControlsAction(b.linkId, controlsForm())).toMatchObject(denied);
    expect(await revokeShareLinkAction(b.linkId, bLink!.id)).toMatchObject(denied);
    expect(await revokeAllShareLinksAction(b.linkId)).toMatchObject(denied);
    expect(await disconnectGoogleAction(b.linkId)).toMatchObject(denied);
    expect(await requestDeletionAction(b.linkId, form({ confirm: "EXCLUIR" }))).toMatchObject(denied);
    expect(await cancelDeletionAction(b.linkId)).toMatchObject(denied);
    expect(await endLinkAction(b.linkId)).toMatchObject(denied);
    // Link de profissional de outra família, pedido pelo próprio vínculo: também não.
    expect(await revokeShareLinkAction(a.linkId, bLink!.id)).toMatchObject({ ok: false, error: "Link não encontrado." });
    // Identificadores inválidos.
    expect(await saveTeenControlsAction("nao-e-um-id", controlsForm())).toMatchObject(denied);
    expect(await saveTeenControlsAction("00000000-0000-0000-0000-000000000000", controlsForm())).toMatchObject(denied);

    // O adolescente também não usa as ações do painel sobre a própria conta.
    actAs(b.teen);
    expect(await saveTeenControlsAction(b.linkId, controlsForm({ allowPurchases: "on" }))).toMatchObject(denied);
    expect(await requestDeletionAction(b.linkId, form({ confirm: "EXCLUIR" }))).toMatchObject(denied);
    // Nem um adulto qualquer.
    actAs(adult);
    expect(await endLinkAction(b.linkId)).toMatchObject(denied);

    // Nada mudou na família B.
    const [bControls] = await db.select().from(teenControls).where(eq(teenControls.teenId, b.teen.id));
    expect(bControls).toMatchObject({ allowProfessionals: true, allowPurchases: false });
    expect(await db.select().from(shareLinks).where(and(eq(shareLinks.userId, b.teen.id), isNull(shareLinks.revokedAt)))).toHaveLength(1);
    expect(await db.select().from(googleAccounts).where(eq(googleAccounts.userId, b.teen.id))).toHaveLength(1);
    const [bTeen] = await db.select().from(users).where(eq(users.id, b.teen.id));
    expect(bTeen!.deletionScheduledFor).toBeNull();
    expect(await db.select().from(guardianLinks).where(and(eq(guardianLinks.id, b.linkId), eq(guardianLinks.status, "ativo")))).toHaveLength(1);
    expect(await db.select().from(familyEvents).where(eq(familyEvents.teenId, b.teen.id))).toHaveLength(bEvents.length);
    expect(await linkedTeens(a.guardian.id)).toEqual([expect.objectContaining({ linkId: a.linkId })]);
  });

  it("o painel não mostra dados pessoais do adolescente (diário, e-mail, data de nascimento)", async () => {
    const { teen, guardian, linkId } = await family();
    const secret = `segredo-do-diario-${Date.now()}`;
    await db.insert(journalEntries).values({ userId: teen.id, date: today(), content: sealFor(teen.id)(secret) });
    const view = await teenOverview(guardian.id, linkId);
    const json = JSON.stringify(view);
    expect(view?.teen).toEqual({ firstName: "Bia", age: 15, deletionScheduledFor: null });
    expect(json).not.toContain(secret);
    expect(json).not.toContain(teen.email);
    expect(json).not.toContain(birthDateForAge(15));
    expect(json).not.toContain(teen.id);
    // E-mails dos responsáveis aparecem mascarados.
    expect(view?.guardians[0]?.email).toMatch(/•••@example\.com$/);
  });
});

describe("exclusão da conta e dos dados", () => {
  it("pedida pelo responsável: confirmação, prazo de 7 dias, aviso, cancelamento e exclusão pela tarefa diária", async () => {
    const { teen, guardian, linkId } = await family();
    actAs(guardian);
    await saveTeenControlsAction(linkId, controlsForm({ allowProfessionals: "on" }));
    await newShareLink(teen);
    actAs(guardian);
    expect(await requestDeletionAction(linkId, deletionForm(guardian, { confirm: "apagar" }))).toMatchObject({ ok: false, error: expect.stringMatching(/EXCLUIR/) });
    // Um aparelho aberto não basta: a senha do responsável é conferida.
    expect(await requestDeletionAction(linkId, form({ confirm: "EXCLUIR" }))).toMatchObject({ ok: false, error: "Informe a sua senha atual." });
    expect(await requestDeletionAction(linkId, deletionForm(guardian, { password: "senha-errada-2027" }))).toMatchObject({ ok: false, error: "Senha atual incorreta." });
    expect((await db.select().from(users).where(eq(users.id, teen.id)))[0]!.deletionScheduledFor).toBeNull();
    expect(await requestDeletionAction(linkId, deletionForm(guardian, { confirm: "excluir" }))).toMatchObject({ ok: true });
    const [scheduled] = await db.select().from(users).where(eq(users.id, teen.id));
    const days = (scheduled!.deletionScheduledFor!.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
    expect(scheduled!.deletionRequestedBy).toBe(guardian.id);
    expect(await db.select().from(shareLinks).where(and(eq(shareLinks.userId, teen.id), isNull(shareLinks.revokedAt)))).toHaveLength(0);
    expect((await teenNotices(teen.id))[0]).toMatchObject({ title: "Seu responsável pediu a exclusão da conta" });

    // A tarefa diária ainda não apaga (o prazo não venceu); cancelar desfaz o pedido.
    await purgeScheduledDeletions();
    expect(await db.select().from(users).where(eq(users.id, teen.id))).toHaveLength(1);
    expect(await cancelDeletionAction(linkId)).toMatchObject({ ok: true });
    expect((await db.select().from(users).where(eq(users.id, teen.id)))[0]!.deletionScheduledFor).toBeNull();

    // De novo, agora com o prazo vencido: a tarefa diária apaga a conta e tudo dela.
    await requestDeletionAction(linkId, deletionForm(guardian));
    await db.update(users).set({ deletionScheduledFor: new Date(Date.now() - 60_000) }).where(eq(users.id, teen.id));
    await dailyCleanup();
    expect(await db.select().from(users).where(eq(users.id, teen.id))).toHaveLength(0);
    expect(await db.select().from(guardianLinks).where(eq(guardianLinks.teenId, teen.id))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, guardian.id))).toHaveLength(1);
    expect(await linkedTeens(guardian.id)).toEqual([]);
  });

  it("quem completou 18 anos sai da supervisão: o vínculo acaba e um pedido de exclusão perde efeito", async () => {
    const { teen, guardian, linkId } = await family(17);
    actAs(guardian);
    expect(await requestDeletionAction(linkId, deletionForm(guardian))).toMatchObject({ ok: true });
    await db.update(users).set({ birthDate: birthDateForAge(18), deletionScheduledFor: new Date(Date.now() - 60_000) }).where(eq(users.id, teen.id));
    // Antes mesmo da tarefa diária, o painel já não alcança a conta.
    expect(await teenOverview(guardian.id, linkId)).toBeNull();
    expect(await cancelDeletionAction(linkId)).toMatchObject({ ok: false });
    expect(await purgeScheduledDeletions()).toMatchObject({ cancelled: expect.any(Number) });
    const [row] = await db.select().from(users).where(eq(users.id, teen.id));
    expect(row).toBeTruthy();
    expect(row!.deletionScheduledFor).toBeNull();
    expect(await endLinksAtAdulthood()).toBeGreaterThanOrEqual(1);
    const [link] = await db.select().from(guardianLinks).where(eq(guardianLinks.id, linkId));
    expect(link).toMatchObject({ status: "encerrado", endedBy: "maioridade" });
    expect((await familyGate(teen.id, "profissionais")).ok).toBe(true);
  });

  it("o responsável pode deixar de acompanhar e excluir a própria conta; a do adolescente continua", async () => {
    const { teen, guardian, linkId } = await family();
    actAs(guardian);
    await expectRedirect(endLinkAction(linkId), "/familia");
    expect(await linkedTeens(guardian.id)).toEqual([]);
    expect((await teenNotices(teen.id))[0]).toMatchObject({ title: "Um responsável deixou de acompanhar a conta" });
    actAs(guardian);
    // Excluir pede a confirmação por escrito e a senha, como em Ajustes.
    expect(await deleteAccount(form({ confirmation: "EXCLUIR", password: "senha-errada-2027" }))).toMatchObject({ ok: false, error: "Senha atual incorreta." });
    expect(await deleteAccount(form({ password: guardian.password! }))).toMatchObject({ ok: false, error: expect.stringMatching(/EXCLUIR/) });
    await expectRedirect(deleteAccount(form({ confirmation: "EXCLUIR", password: guardian.password! })), "/entrar?conta=excluida");
    expect(await db.select().from(users).where(eq(users.id, guardian.id))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, teen.id))).toHaveLength(1);
  });

  it("o responsável troca a própria senha no painel, e os outros aparelhos dele são desconectados", async () => {
    const { guardian } = await family();
    await db.insert(sessions).values({ userId: guardian.id, tokenHash: `outro-aparelho-${guardian.id}`, expiresAt: new Date(Date.now() + 86_400_000) });
    actAs(guardian);
    const next = { next: "nova-senha-do-responsavel-2027", confirm: "nova-senha-do-responsavel-2027" };
    expect(await changePassword(form({ current: "senha-errada-2027", ...next }))).toMatchObject({ ok: false });
    expect(await changePassword(form({ current: guardian.password!, ...next }))).toMatchObject({ ok: true, message: expect.stringMatching(/1 outro aparelho foi desconectado/) });
    expect(await db.select().from(sessions).where(eq(sessions.userId, guardian.id))).toHaveLength(1);
  });

  it("quem pediu a exclusão não deixa de acompanhar nem exclui a própria conta antes de cancelar", async () => {
    const { teen, guardian, linkId } = await family();
    actAs(guardian);
    expect(await requestDeletionAction(linkId, deletionForm(guardian))).toMatchObject({ ok: true });
    const pending = { ok: false, error: expect.stringMatching(/Há uma exclusão de conta agendada por você/) };
    expect(await endLinkAction(linkId)).toMatchObject(pending);
    expect(await deleteAccount(form({ confirmation: "EXCLUIR", password: guardian.password! }))).toMatchObject(pending);
    expect(await linkedTeens(guardian.id)).toHaveLength(1);
    expect(await cancelDeletionAction(linkId)).toMatchObject({ ok: true });
    await expectRedirect(endLinkAction(linkId), "/familia");
    expect((await db.select().from(users).where(eq(users.id, teen.id)))[0]!.deletionScheduledFor).toBeNull();
  });

  it("responsável suspenso pela administração: a exclusão que ele pediu é cancelada e o adolescente é avisado", async () => {
    const { teen, guardian, linkId } = await family();
    actAs(guardian);
    expect(await requestDeletionAction(linkId, deletionForm(guardian))).toMatchObject({ ok: true });
    const admin = await createUserWithoutEmail();
    await makeAdmin(admin);
    actAs(admin);
    expect(await setUserSuspended(guardian.id, true)).toMatchObject({ ok: true });
    expect((await db.select().from(users).where(eq(users.id, teen.id)))[0]).toMatchObject({ deletionScheduledFor: null, deletionRequestedBy: null });
    expect((await teenNotices(teen.id))[0]).toMatchObject({ title: "O pedido de exclusão foi cancelado", body: expect.stringMatching(/não acompanha mais a sua conta/) });
  });

  it("a tarefa diária não apaga a conta se quem pediu não acompanha mais (vínculo encerrado)", async () => {
    const { teen, guardian, linkId } = await family();
    actAs(guardian);
    expect(await requestDeletionAction(linkId, deletionForm(guardian))).toMatchObject({ ok: true });
    await db.update(guardianLinks).set({ status: "encerrado", endedAt: new Date() }).where(eq(guardianLinks.id, linkId));
    await db.update(users).set({ deletionScheduledFor: new Date(Date.now() - 60_000) }).where(eq(users.id, teen.id));
    await purgeScheduledDeletions();
    expect((await db.select().from(users).where(eq(users.id, teen.id)))[0]).toMatchObject({ deletionScheduledFor: null, deletionRequestedBy: null });
  });

  it("conta de responsável que também quer usar o app segue para a configuração inicial", async () => {
    const { guardian } = await family();
    actAs(guardian);
    await expectRedirect(startUsingAppAction(), "/onboarding");
    const [row] = await db.select({ kind: users.kind }).from(users).where(eq(users.id, guardian.id));
    expect(row?.kind).toBe("pessoa");
  });
});

describe("tempo de uso e portabilidade", () => {
  it("só conta para menores, e no máximo o tempo que passou: várias abas não dobram; a rota só aceita o próprio site", async () => {
    const { teen, guardian, linkId } = await family();
    const t0 = new Date();
    const at = (seconds: number) => new Date(t0.getTime() + seconds * 1000);
    // Versão antiga ainda aberta: um minuto por vez.
    expect(await recordUsage(teen.id, 1, t0)).toBe(true);
    expect(await recordUsage(teen.id, 1, at(20))).toBe(false);
    expect(await recordUsage(teen.id, 1, at(61))).toBe(true);
    expect(await recordUsage(adult.id, 5, t0)).toBeNull();
    const total = async () => (await usageByDay(teen.id, 1)).at(-1)!.minutes;
    expect(await total()).toBe(2);
    // Cinco minutos de uma vez; a outra aba manda os mesmos cinco logo depois.
    expect(await recordUsage(teen.id, 5, at(361))).toBe(true);
    expect(await recordUsage(teen.id, 5, at(363))).toBe(false);
    expect(await total()).toBe(7);
    // Mais do que passou de verdade: só o que passou.
    expect(await recordUsage(teen.id, 60, at(361 + 180))).toBe(true);
    expect(await total()).toBe(10);
    // Ao mesmo tempo: uma só conta.
    const both = await Promise.all([recordUsage(teen.id, 5, at(900)), recordUsage(teen.id, 5, at(900)), recordUsage(teen.id, 5, at(901))]);
    expect(both.filter(Boolean)).toHaveLength(1);
    expect(await total()).toBe(15);
    await db.update(usageMinutes).set({ minutes: 2 }).where(eq(usageMinutes.userId, teen.id));
    const days = await usageByDay(teen.id, 7);
    expect(days).toHaveLength(7);
    expect(days.at(-1)).toEqual({ date: today(), minutes: 2 });
    expect((await teenOverview(guardian.id, linkId))?.usage.at(-1)?.minutes).toBe(2);

    actAs(teen);
    const report = async (body?: string) => (await usageRoute(new Request("http://localhost:3000/api/uso", { method: "POST", body }))).json();
    await db.update(usageMinutes).set({ lastPingAt: new Date(Date.now() - 200_000) }).where(eq(usageMinutes.userId, teen.id));
    expect(await report('{"minutes":3}')).toMatchObject({ ok: true, counted: true, minutes: 5 });
    // Logo depois, nada a somar; mesmo assim a tela recebe o total certo. Corpo estragado não quebra.
    expect(await report('{"minutes":3}')).toMatchObject({ ok: true, counted: false, minutes: 5 });
    expect(await report("{{")).toMatchObject({ ok: true, counted: false, minutes: 5 });
    actAs(adult);
    expect(await report('{"minutes":3}')).toMatchObject({ ok: true, counted: false, minutes: null });
    actAs(teen);
    const cross = await usageRoute(new Request("http://localhost:3000/api/uso", { method: "POST", headers: { origin: "https://site-malicioso.example" } }));
    expect(cross.status).toBe(403);
    signOut();
    expect((await usageRoute(new Request("http://localhost:3000/api/uso", { method: "POST" }))).status).toBe(401);

    // Retenção: minutos com mais de 90 dias somem na tarefa diária.
    await db.insert(usageMinutes).values({ userId: teen.id, date: "2020-01-01", minutes: 30 });
    await dailyCleanup();
    expect(await db.select().from(usageMinutes).where(and(eq(usageMinutes.userId, teen.id), eq(usageMinutes.date, "2020-01-01")))).toHaveLength(0);
  });

  it("a exportação inclui a supervisão: o adolescente vê responsáveis, permissões, uso e histórico", async () => {
    const { teen, guardian, linkId } = await family();
    actAs(guardian);
    await saveTeenControlsAction(linkId, controlsForm({ dailyLimitMin: "120" }));
    await recordUsage(teen.id, 1);
    actAs(teen);
    const body = (await (await exportRoute()).json()) as { family: { guardians: unknown[]; controls: unknown; usageMinutesByDay: unknown[]; events: unknown[] } };
    expect(body.family.guardians).toEqual([expect.objectContaining({ name: "Carla Responsável", status: "ativo" })]);
    expect(body.family.controls).toMatchObject({ dailyLimitMin: 120, allowProfessionals: false });
    expect(body.family.usageMinutesByDay).toHaveLength(1);
    expect(body.family.events.length).toBeGreaterThanOrEqual(2);

    actAs(guardian);
    const mine = (await (await exportRoute()).json()) as { family: { followedAccounts: Array<{ name: string }> }; profile: unknown };
    expect(mine.family.followedAccounts).toEqual([expect.objectContaining({ name: "Bia", status: "ativo" })]);
    expect(mine.profile).toBeNull();
  });
});

describe("pedido de autorização: quem recusa exclui; e a página do convite", () => {
  it("o link do painel não é oferecido quando o responsável recusa", async () => {
    const { teen, guardianEmail } = await signupTeen(13);
    const mail = (await inbox(guardianEmail)).find((m) => m.kind === "responsavel")!;
    signOut();
    const result = await guardianDecisionAction(form({ token: tokenFrom(mail.text, "/responsavel"), decision: "nao_autorizo" }));
    expect(result).toMatchObject({ ok: true, data: { decision: "recusado" } });
    expect(result.ok && result.data?.panelUrl).toBeFalsy();
    expect(await db.select().from(users).where(eq(users.id, teen.id))).toHaveLength(0);
  });

  it("a rota de conexão do Google confere de novo a permissão no retorno", async () => {
    const { teen } = await signupTeen(15);
    const { GET: callback } = await import("@/app/api/google/callback/route");
    actAs(teen);
    const res = await callback(
      new NextRequest(`http://localhost:3000/api/google/callback?code=abc&state=ESTADO`, { headers: { cookie: `${SESSION_COOKIE}=${teen.token}; p27_google_state=ESTADO.${teen.id}` } }),
    );
    expect(res.headers.get("location")).toBe("http://localhost:3000/ajustes?google=responsavel#integracoes");
    expect(await db.select().from(googleAccounts).where(eq(googleAccounts.userId, teen.id))).toHaveLength(0);
  });
});
