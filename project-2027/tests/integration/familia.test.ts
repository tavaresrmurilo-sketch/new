import { and, desc, eq, isNull } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { confirmEmailAction, guardianDecisionAction, registerAction } from "@/app/(auth)/actions";
import { acceptFamilyInviteAction, createGuardianAccountAction } from "@/app/(auth)/responsavel/vincular/actions";
import { createShareLink, inviteGuardianToPanel, redeemCouponAction, startPremiumTrial } from "@/app/(app)/ajustes/actions";
import { GET as exportRoute } from "@/app/api/export/route";
import { GET as googleConnect } from "@/app/api/google/connect/route";
import { POST as usageRoute } from "@/app/api/uso/route";
import {
  cancelDeletionAction,
  deleteGuardianAccountAction,
  disconnectGoogleAction,
  endLinkAction,
  inviteCoGuardianAction,
  requestDeletionAction,
  revokeAllShareLinksAction,
  revokeShareLinkAction,
  saveTeenControlsAction,
  startUsingAppAction,
} from "@/app/familia/actions";
import { completeOnboarding } from "@/app/onboarding/actions";
import { requireProfile, SESSION_COOKIE } from "@/lib/auth/session";
import { encrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { emailLog, emailTokens, familyEvents, featureFlags, googleAccounts, guardianLinks, journalEntries, notifications, referrals, shareLinks, teenControls, usageMinutes, users } from "@/lib/db/schema";
import {
  endLinksAtAdulthood,
  familyGate,
  isSupervised,
  linkedTeens,
  peekFamilyInvite,
  purgeScheduledDeletions,
  recordUsagePing,
  teenOverview,
  usageByDay,
} from "@/lib/family/service";
import { setFlag } from "@/lib/flags";
import { attachReferral, findReferrer, getOrCreateReferralCode } from "@/lib/referrals";
import { dailyCleanup } from "@/lib/reminders-runner";
import { actAs, birthDateForAge, createUser, expectRedirect, form, freshIp, onboardingForm, signOut, signupForm, today, uniqueEmail, type TestUser } from "./helpers";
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
  EMAIL_FROM: "PROJECT 2027 <no-reply@example.com>",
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
  await db.delete(featureFlags).where(eq(featureFlags.key, "monetizacao"));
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

/** Adolescente de verdade: cadastro com o e-mail do responsável, confirmação do e-mail e configuração. */
async function signupTeen(age = 15, guardianEmail = uniqueEmail("resp")): Promise<{ teen: TestUser; guardianEmail: string }> {
  signOut();
  const ip = freshIp();
  request.ip = ip;
  const fd = signupForm({ name: "Bia Teste Lima", birthDate: birthDateForAge(age), guardianConsent: "on", guardianEmail });
  await expectRedirect(registerAction(fd), "/confirme-seu-email");
  const email = String(fd.get("email")).toLowerCase();
  const verify = tokenFrom((await inbox(email)).find((m) => m.kind === "verificacao")!.text, "/verificar-email");
  signOut();
  request.ip = ip;
  await expectRedirect(confirmEmailAction(form({ token: verify })), "/onboarding");
  const token = request.cookies.get(SESSION_COOKIE)!;
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  const teen: TestUser = { id: row!.id, email, password: String(fd.get("password")), token, ip };
  actAs(teen);
  await expectRedirect(completeOnboarding(onboardingForm({ name: "Bia Teste Lima" })), "/hoje");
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

const controlsForm = (values: Record<string, string> = {}) => form({ dailyLimitMin: "", ...values });

async function teenNotices(teenId: string) {
  return db.select({ title: notifications.title, body: notifications.body, url: notifications.url }).from(notifications).where(eq(notifications.userId, teenId)).orderBy(desc(notifications.createdAt));
}

async function newShareLink(teen: TestUser, label = "Personal Rui") {
  actAs(teen);
  return createShareLink(form({ label, days: "30" }));
}

describe("vínculo seguro e conta própria do responsável", () => {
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

    await setFlag("monetizacao", true, adult.id);
    actAs(teen);
    expect(await startPremiumTrial()).toMatchObject({ ok: false, error: expect.stringMatching(/autorização do seu responsável/) });
    expect(await redeemCouponAction(form({ code: "QUALQUER1" }))).toMatchObject({ ok: false, error: expect.stringMatching(/autorização do seu responsável/) });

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
    expect(await startPremiumTrial()).toMatchObject({ ok: true });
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
    await db.insert(journalEntries).values({ userId: teen.id, date: today(), content: secret });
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
    expect(await requestDeletionAction(linkId, form({ confirm: "apagar" }))).toMatchObject({ ok: false, error: expect.stringMatching(/EXCLUIR/) });
    expect(await requestDeletionAction(linkId, form({ confirm: "excluir" }))).toMatchObject({ ok: true });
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
    await requestDeletionAction(linkId, form({ confirm: "EXCLUIR" }));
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
    await requestDeletionAction(linkId, form({ confirm: "EXCLUIR" }));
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
    await expectRedirect(deleteGuardianAccountAction(), "/entrar?conta=excluida");
    expect(await db.select().from(users).where(eq(users.id, guardian.id))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, teen.id))).toHaveLength(1);
  });

  it("conta de responsável que também quer usar o app segue para a configuração inicial", async () => {
    const { guardian } = await family();
    actAs(guardian);
    await expectRedirect(startUsingAppAction(), "/onboarding");
    const [row] = await db.select({ kind: users.kind }).from(users).where(eq(users.id, guardian.id));
    expect(row?.kind).toBe("pessoa");
    // Conta comum não usa a exclusão "de responsável" (usa Ajustes › Seus dados).
    expect(await deleteGuardianAccountAction()).toMatchObject({ ok: false });
  });
});

describe("tempo de uso e portabilidade", () => {
  it("só conta para menores, um minuto por sinal, sem dobrar com várias abas; a rota só aceita o próprio site", async () => {
    const { teen, guardian, linkId } = await family();
    const t0 = new Date();
    expect(await recordUsagePing(teen.id, t0)).toBe(true);
    expect(await recordUsagePing(teen.id, new Date(t0.getTime() + 20_000))).toBe(false);
    expect(await recordUsagePing(teen.id, new Date(t0.getTime() + 61_000))).toBe(true);
    expect(await recordUsagePing(adult.id, t0)).toBe(false);
    const days = await usageByDay(teen.id, 7);
    expect(days).toHaveLength(7);
    expect(days.at(-1)).toEqual({ date: today(), minutes: 2 });
    expect((await teenOverview(guardian.id, linkId))?.usage.at(-1)?.minutes).toBe(2);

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
    await recordUsagePing(teen.id);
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
