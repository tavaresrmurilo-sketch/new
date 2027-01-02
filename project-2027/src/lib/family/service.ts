import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { sendCoGuardianInvite, sendFamilyInvite } from "@/lib/auth/account-email";
import { isDisposableEmail } from "@/lib/auth/disposable-domains";
import { consumeEmailToken, peekEmailToken } from "@/lib/auth/email-tokens";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { isTestRecipient } from "@/lib/email/send";
import { familyEvents, googleAccounts, guardianLinks, shareLinks, teenControls, usageMinutes, users } from "@/lib/db/schema";
import { addDays, zonedNow } from "@/lib/dates";
import { disconnectGoogle } from "@/lib/google";
import { notify } from "@/lib/notifications";
import { ADULT_AGE, ageOn, isMinorOrUnknown } from "@/lib/profile-options";
import { zEmail } from "@/lib/validation";
import {
  BLOCKED_MESSAGE,
  DELETION_GRACE_DAYS,
  describeChanges,
  featureAllowed,
  maskGuardianEmail,
  MAX_GUARDIANS,
  PENDING_DELETION,
  PROTECTIVE_DEFAULTS,
  type FamilyFeature,
  type TeenControls,
} from "./rules";

/**
 * Supervisão parental: vínculo entre responsável e adolescente, permissões, revogações e exclusão.
 *
 * Isolamento entre famílias: toda ação do responsável passa por `guardianLink`, que só encontra o
 * vínculo se ele for daquele responsável e estiver ativo. Sem vínculo, nada é lido nem alterado.
 *
 * Privacidade do adolescente: o responsável vê só o necessário para supervisionar (permissões,
 * integrações, links de profissionais, tempo total de uso por dia e o histórico da supervisão).
 * Conversas, diário, refeições, treinos, sono e anotações nunca aparecem no painel.
 */

export type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };
const ok = <T>(data: T): Result<T> => ({ ok: true, data });
const fail = (error: string): Result<never> => ({ ok: false, error });

const today = () => zonedNow("America/Sao_Paulo").date;

/* ---------------------------------- Regras --------------------------------- */

export async function controlsFor(teenId: string): Promise<TeenControls> {
  const [row] = await db.select().from(teenControls).where(eq(teenControls.teenId, teenId)).limit(1);
  if (!row) return { ...PROTECTIVE_DEFAULTS };
  return { allowProfessionals: row.allowProfessionals, allowGoogleCalendar: row.allowGoogleCalendar, allowPurchases: row.allowPurchases, dailyLimitMin: row.dailyLimitMin };
}

async function accountOf(userId: string) {
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email, birthDate: users.birthDate, kind: users.kind, deletionScheduledFor: users.deletionScheduledFor, guardianEmail: users.guardianEmail, guardianConfirmedAt: users.guardianConfirmedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row ?? null;
}

/** Menor de 18 (ou sem data de nascimento): vale o modo protetivo. */
export async function isMinorAccount(userId: string): Promise<boolean> {
  const account = await accountOf(userId);
  return isMinorOrUnknown(ageOn(account?.birthDate, today()));
}

/** Confere se a pessoa pode usar uma função controlada pela supervisão. */
export async function familyGate(userId: string, feature: FamilyFeature): Promise<{ ok: true } | { ok: false; error: string }> {
  const minor = await isMinorAccount(userId);
  if (!minor) return { ok: true };
  const controls = feature === "indicacoes" || feature === "ranking" ? PROTECTIVE_DEFAULTS : await controlsFor(userId);
  return featureAllowed(minor, controls, feature) ? { ok: true } : { ok: false, error: BLOCKED_MESSAGE[feature] };
}

/* --------------------------------- Vínculos -------------------------------- */

/** Vínculo ativo deste responsável (isolamento: o de outra família não é encontrado). */
export async function guardianLink(guardianId: string, linkId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(linkId)) return null;
  const [row] = await db
    .select({ linkId: guardianLinks.id, teenId: guardianLinks.teenId, since: guardianLinks.createdAt, birthDate: users.birthDate })
    .from(guardianLinks)
    .innerJoin(users, eq(users.id, guardianLinks.teenId))
    .where(and(eq(guardianLinks.id, linkId), eq(guardianLinks.guardianId, guardianId), eq(guardianLinks.status, "ativo")))
    .limit(1);
  // Aos 18 anos a supervisão termina: o vínculo deixa de valer mesmo antes da tarefa diária encerrá-lo.
  if (!row || !isMinorOrUnknown(ageOn(row.birthDate, today()))) return null;
  return { linkId: row.linkId, teenId: row.teenId, since: row.since };
}

/** Adolescentes acompanhados por este responsável. */
export async function linkedTeens(guardianId: string) {
  const rows = await db
    .select({ linkId: guardianLinks.id, teenId: users.id, name: users.name, birthDate: users.birthDate, since: guardianLinks.createdAt, deletionScheduledFor: users.deletionScheduledFor })
    .from(guardianLinks)
    .innerJoin(users, eq(users.id, guardianLinks.teenId))
    .where(and(eq(guardianLinks.guardianId, guardianId), eq(guardianLinks.status, "ativo")))
    .orderBy(asc(guardianLinks.createdAt));
  return rows
    .map((r) => ({ linkId: r.linkId, teenId: r.teenId, firstName: r.name.split(" ")[0] ?? r.name, age: ageOn(r.birthDate, today()), since: r.since, deletionScheduledFor: r.deletionScheduledFor }))
    .filter((t) => isMinorOrUnknown(t.age));
}

/** Responsáveis que acompanham a conta (para a transparência na tela do adolescente). */
export async function activeGuardians(teenId: string) {
  const rows = await db
    .select({ linkId: guardianLinks.id, name: users.name, email: users.email, since: guardianLinks.createdAt })
    .from(guardianLinks)
    .innerJoin(users, eq(users.id, guardianLinks.guardianId))
    .where(and(eq(guardianLinks.teenId, teenId), eq(guardianLinks.status, "ativo")))
    .orderBy(asc(guardianLinks.createdAt));
  return rows.map((r) => ({ linkId: r.linkId, name: r.name, email: maskGuardianEmail(r.email), since: r.since }));
}

async function logEvent(teenId: string, actorId: string | null, action: string, details: Record<string, unknown> = {}) {
  const [row] = await db.insert(familyEvents).values({ teenId, actorId, action, details }).returning({ id: familyEvents.id });
  return row!.id;
}

async function tellTeen(teenId: string, eventId: number, title: string, body: string, push = false) {
  await notify(teenId, { category: "sistema", title, body, url: "/ajustes#familia", dedupeKey: `familia:${eventId}` }, { push }).catch(() => undefined);
}

async function activeGuardianCount(teenId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(guardianLinks).where(and(eq(guardianLinks.teenId, teenId), eq(guardianLinks.status, "ativo")));
  return row?.n ?? 0;
}

/**
 * Convite válido (sem usar): para quem é e de qual adolescente. Há dois tipos: o do e-mail do
 * responsável informado no cadastro ("familia", que deixa de valer se o adolescente trocar esse
 * e-mail) e o que um responsável já vinculado manda para o outro ("familia_co", que só vale
 * enquanto houver responsável vinculado).
 */
export async function peekFamilyInvite(token: unknown) {
  const own = await peekEmailToken(token, "familia");
  const co = own ? null : await peekEmailToken(token, "familia_co");
  const pending = own ?? co;
  if (!pending) return null;
  const teen = await accountOf(pending.userId);
  if (!teen) return null;
  if (own && teen.guardianEmail?.toLowerCase() !== pending.email) return null;
  if (co && (await activeGuardianCount(teen.id)) === 0) return null;
  return { teenId: teen.id, teenFirstName: teen.name.split(" ")[0] ?? teen.name, email: pending.email, purpose: own ? ("familia" as const) : ("familia_co" as const) };
}

/**
 * Aceita o convite com a conta do responsável. O e-mail da conta precisa ser o do convite (que só
 * chegou a quem controla esse e-mail), a conta precisa ser de adulto e diferente da do adolescente.
 */
export async function acceptFamilyInvite(token: unknown, guardianId: string): Promise<Result<{ linkId: string }>> {
  const invite = await peekFamilyInvite(token);
  if (!invite) return fail("Este convite expirou ou já foi usado. Peça um novo ao adolescente (Ajustes › Família).");
  const guardian = await accountOf(guardianId);
  if (!guardian) return fail("Conta não encontrada.");
  if (guardian.email.toLowerCase() !== invite.email) return fail(`Este convite é para outro e-mail (${maskGuardianEmail(invite.email)}). Entre com a conta desse e-mail.`);
  if (guardian.id === invite.teenId) return fail("O responsável precisa ter uma conta própria.");
  if (!(await isMinorAccount(invite.teenId))) return fail("Esta conta já é de um adulto: o painel da família vale só para menores de 18 anos.");
  const age = ageOn(guardian.birthDate, today());
  if (age === null || age < ADULT_AGE) return fail("O painel da família é para responsáveis maiores de 18 anos.");
  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(guardianLinks)
    .where(and(eq(guardianLinks.teenId, invite.teenId), eq(guardianLinks.status, "ativo"), sql`${guardianLinks.guardianId} <> ${guardianId}`));
  if (n >= MAX_GUARDIANS) return fail(`A conta já tem ${MAX_GUARDIANS} responsáveis vinculados.`);
  const used = await consumeEmailToken(token, invite.purpose);
  if (!used || used.userId !== invite.teenId) return fail("Este convite expirou ou já foi usado.");
  const [link] = await db
    .insert(guardianLinks)
    .values({ teenId: invite.teenId, guardianId, status: "ativo" })
    .onConflictDoUpdate({ target: [guardianLinks.teenId, guardianLinks.guardianId], set: { status: "ativo", createdAt: new Date(), endedAt: null, endedBy: null } })
    .returning({ id: guardianLinks.id });
  // Aceitar o convite enviado ao e-mail do responsável também confirma a autorização da conta.
  await db.update(users).set({ guardianConfirmedAt: new Date() }).where(and(eq(users.id, invite.teenId), isNull(users.guardianConfirmedAt)));
  const eventId = await logEvent(invite.teenId, guardianId, "vinculo_criado");
  await tellTeen(invite.teenId, eventId, "Seu responsável começou a acompanhar a conta", `${guardian.name.split(" ")[0]} agora vê as permissões, os links de profissionais e o tempo de uso por dia. Conversas, diário, refeições, treinos e sono continuam só seus.`);
  return ok({ linkId: link!.id });
}

const accountSchemaError = (password: string, name: string): string | null => {
  if (name.trim().length < 2 || name.trim().length > 60) return "Informe seu nome.";
  return passwordProblem(password);
};

/**
 * Conta própria do responsável, criada a partir do convite (o e-mail já está provado pelo link).
 * Não tem perfil de saúde: abre direto o painel da família.
 */
export async function createGuardianAccount(input: { token: unknown; name: string; password: string; birthDate: string; acceptTerms: boolean }): Promise<Result<{ userId: string; linkId: string }>> {
  const invite = await peekFamilyInvite(input.token);
  if (!invite) return fail("Este convite expirou ou já foi usado. Peça um novo ao adolescente (Ajustes › Família).");
  const problem = accountSchemaError(input.password, input.name);
  if (problem) return fail(problem);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) return fail("Informe sua data de nascimento.");
  const age = ageOn(input.birthDate, today());
  if (age === null || age < ADULT_AGE || age > 120) return fail("O painel da família é para responsáveis maiores de 18 anos.");
  if (!input.acceptTerms) return fail("Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.");
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, invite.email)).limit(1);
  if (existing) return fail("Já existe uma conta com este e-mail. Entre com ela para vincular.");
  const now = new Date();
  const [created] = await db
    .insert(users)
    .values({
      email: invite.email,
      passwordHash: await hashPassword(input.password),
      name: input.name.trim(),
      birthDate: input.birthDate,
      termsAcceptedAt: now,
      emailVerifiedAt: now,
      kind: "responsavel",
      // Convite de uma conta de teste (e-mail reservado a testes): a conta do responsável também é de teste.
      isTest: isTestRecipient(invite.email),
    })
    .returning({ id: users.id });
  const accepted = await acceptFamilyInvite(input.token, created!.id);
  if (!accepted.ok) {
    await db.delete(users).where(eq(users.id, created!.id));
    return accepted;
  }
  return ok({ userId: created!.id, linkId: accepted.data.linkId });
}

/* ------------------------------- Permissões -------------------------------- */

export async function updateTeenControls(guardianId: string, linkId: string, next: TeenControls): Promise<Result<{ changes: string[] }>> {
  const link = await guardianLink(guardianId, linkId);
  if (!link) return fail("Vínculo não encontrado.");
  const before = await controlsFor(link.teenId);
  const changes = describeChanges(before, next);
  if (changes.length === 0) return ok({ changes });
  await db
    .insert(teenControls)
    .values({ teenId: link.teenId, ...next, updatedAt: new Date(), updatedBy: guardianId })
    .onConflictDoUpdate({ target: teenControls.teenId, set: { ...next, updatedAt: new Date(), updatedBy: guardianId } });
  // Desligar já vale para o que estava ligado: links de profissionais revogados e Google desconectado.
  if (before.allowProfessionals && !next.allowProfessionals) await revokeAllShareLinks(link.teenId);
  if (before.allowGoogleCalendar && !next.allowGoogleCalendar) await disconnectGoogle(link.teenId).catch(() => undefined);
  const eventId = await logEvent(link.teenId, guardianId, "permissoes", { changes });
  await tellTeen(link.teenId, eventId, "Seu responsável mudou as permissões", `O que mudou: ${changes.join("; ")}.`);
  return ok({ changes });
}

async function revokeAllShareLinks(teenId: string): Promise<number> {
  const rows = await db
    .update(shareLinks)
    .set({ revokedAt: new Date() })
    .where(and(eq(shareLinks.userId, teenId), isNull(shareLinks.revokedAt)))
    .returning({ id: shareLinks.id });
  return rows.length;
}

/** Revoga um link de profissional (ou todos) da conta do adolescente. */
export async function revokeTeenShareLinks(guardianId: string, linkId: string, shareLinkId: string | "todos"): Promise<Result<{ revoked: number }>> {
  const link = await guardianLink(guardianId, linkId);
  if (!link) return fail("Vínculo não encontrado.");
  let revoked: number;
  if (shareLinkId === "todos") revoked = await revokeAllShareLinks(link.teenId);
  else {
    if (!/^[0-9a-f-]{36}$/i.test(shareLinkId)) return fail("Link não encontrado.");
    const rows = await db
      .update(shareLinks)
      .set({ revokedAt: new Date() })
      .where(and(eq(shareLinks.id, shareLinkId), eq(shareLinks.userId, link.teenId), isNull(shareLinks.revokedAt)))
      .returning({ id: shareLinks.id });
    revoked = rows.length;
    if (revoked === 0) return fail("Link não encontrado.");
  }
  const eventId = await logEvent(link.teenId, guardianId, "links_revogados", { revoked });
  await tellTeen(link.teenId, eventId, "Seu responsável revogou acessos de profissionais", `${revoked} ${revoked === 1 ? "link de profissional deixou" : "links de profissionais deixaram"} de funcionar.`);
  return ok({ revoked });
}

export async function disconnectTeenGoogle(guardianId: string, linkId: string): Promise<Result> {
  const link = await guardianLink(guardianId, linkId);
  if (!link) return fail("Vínculo não encontrado.");
  await disconnectGoogle(link.teenId).catch(() => undefined);
  const eventId = await logEvent(link.teenId, guardianId, "google_desconectado");
  await tellTeen(link.teenId, eventId, "Seu responsável desconectou o Google Agenda", "Os compromissos deixam de ir para o Google Agenda. Os que já estão no app continuam aqui.");
  return ok(undefined);
}

/** Um responsável vinculado convida o outro responsável (o adolescente é avisado). */
export async function inviteCoGuardian(guardianId: string, linkId: string, rawEmail: unknown): Promise<Result<{ to: string }>> {
  const link = await guardianLink(guardianId, linkId);
  if (!link) return fail("Vínculo não encontrado.");
  const parsed = zEmail.safeParse(rawEmail ?? "");
  if (!parsed.success) return fail("Informe um e-mail válido.");
  const email = parsed.data;
  if (isDisposableEmail(email)) return fail("Use um e-mail válido. E-mails temporários não são aceitos.");
  const [teen, inviter] = await Promise.all([accountOf(link.teenId), accountOf(guardianId)]);
  if (!teen || !inviter) return fail("Vínculo não encontrado.");
  if (email === teen.email.toLowerCase()) return fail("Use o e-mail do outro responsável, não o do adolescente.");
  const linked = await db
    .select({ email: users.email })
    .from(guardianLinks)
    .innerJoin(users, eq(users.id, guardianLinks.guardianId))
    .where(and(eq(guardianLinks.teenId, link.teenId), eq(guardianLinks.status, "ativo")));
  if (linked.some((g) => g.email.toLowerCase() === email)) return fail("Essa pessoa já acompanha a conta.");
  if (linked.length >= MAX_GUARDIANS) return fail(`A conta já tem ${MAX_GUARDIANS} responsáveis vinculados.`);
  const sent = await sendCoGuardianInvite({ id: teen.id, name: teen.name }, inviter.name, email);
  if (!sent.ok) return fail(sent.reason === "rate_limited" ? "Muitos envios para este e-mail. Aguarde uma hora." : "Não foi possível enviar o convite agora. Tente mais tarde.");
  const eventId = await logEvent(link.teenId, guardianId, "convite_enviado", { para: maskGuardianEmail(email) });
  await tellTeen(link.teenId, eventId, "Seu responsável convidou outro responsável", `O convite foi para ${maskGuardianEmail(email)}. Se a pessoa aceitar, ela também passa a acompanhar a conta pelo painel da família.`);
  return ok({ to: maskGuardianEmail(email) });
}

/* --------------------------------- Exclusão -------------------------------- */

/** Pede a exclusão da conta e dos dados do adolescente: acontece em 7 dias (dá para cancelar). */
export async function requestTeenDeletion(guardianId: string, linkId: string, confirm: string): Promise<Result<{ scheduledFor: Date }>> {
  const link = await guardianLink(guardianId, linkId);
  if (!link) return fail("Vínculo não encontrado.");
  if (confirm.trim().toUpperCase() !== "EXCLUIR") return fail("Digite EXCLUIR para confirmar.");
  const scheduledFor = new Date(Date.now() + DELETION_GRACE_DAYS * 86_400_000);
  await db.update(users).set({ deletionScheduledFor: scheduledFor, deletionRequestedBy: guardianId }).where(eq(users.id, link.teenId));
  await revokeAllShareLinks(link.teenId);
  const eventId = await logEvent(link.teenId, guardianId, "exclusao_pedida", { em: scheduledFor.toISOString() });
  const when = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(scheduledFor);
  await tellTeen(link.teenId, eventId, "Seu responsável pediu a exclusão da conta", `A conta e todos os dados serão apagados em ${when}. Até lá, você pode baixar seus dados em Ajustes › Seus dados.`, true);
  return ok({ scheduledFor });
}

/** Há exclusão de conta pedida por este responsável e ainda não feita? */
export async function hasRequestedDeletion(guardianId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.deletionRequestedBy, guardianId), isNotNull(users.deletionScheduledFor)))
    .limit(1);
  return Boolean(row);
}

export async function cancelTeenDeletion(guardianId: string, linkId: string): Promise<Result> {
  const link = await guardianLink(guardianId, linkId);
  if (!link) return fail("Vínculo não encontrado.");
  await db.update(users).set({ deletionScheduledFor: null, deletionRequestedBy: null }).where(eq(users.id, link.teenId));
  const eventId = await logEvent(link.teenId, guardianId, "exclusao_cancelada");
  await tellTeen(link.teenId, eventId, "A exclusão da conta foi cancelada", "Seu responsável cancelou o pedido de exclusão. A conta continua normalmente.");
  return ok(undefined);
}

/** O responsável deixa de acompanhar (o vínculo é encerrado; as permissões ficam como estão). */
export async function endGuardianLink(guardianId: string, linkId: string): Promise<Result> {
  const link = await guardianLink(guardianId, linkId);
  if (!link) return fail("Vínculo não encontrado.");
  const [teen] = await db.select({ scheduled: users.deletionScheduledFor, by: users.deletionRequestedBy }).from(users).where(eq(users.id, link.teenId)).limit(1);
  if (teen?.scheduled && teen.by === guardianId) return fail(`${PENDING_DELETION} deixar de acompanhar.`);
  await db.update(guardianLinks).set({ status: "encerrado", endedAt: new Date(), endedBy: "responsavel" }).where(eq(guardianLinks.id, link.linkId));
  const eventId = await logEvent(link.teenId, guardianId, "vinculo_encerrado");
  await tellTeen(link.teenId, eventId, "Um responsável deixou de acompanhar a conta", "O acompanhamento pelo painel da família foi encerrado por ele.");
  return ok(undefined);
}

const CANCELLED_BECAUSE = {
  maioridade: "Você completou 18 anos: o pedido de exclusão feito pelo responsável deixou de valer. A conta continua normalmente.",
  sem_acompanhamento: "Quem pediu a exclusão não acompanha mais a sua conta: o pedido deixou de valer. A conta continua normalmente.",
} as const;

async function dropDeletionRequest(teenId: string, reason: keyof typeof CANCELLED_BECAUSE): Promise<void> {
  await db.update(users).set({ deletionScheduledFor: null, deletionRequestedBy: null }).where(eq(users.id, teenId));
  const eventId = await logEvent(teenId, null, "exclusao_cancelada", { motivo: reason });
  await tellTeen(teenId, eventId, "O pedido de exclusão foi cancelado", CANCELLED_BECAUSE[reason]);
}

/** Conta suspensa pela administração: os pedidos de exclusão que ela fez deixam de valer na hora. */
export async function dropDeletionRequestsBy(guardianId: string): Promise<number> {
  const pending = await db.select({ id: users.id }).from(users).where(and(eq(users.deletionRequestedBy, guardianId), isNotNull(users.deletionScheduledFor)));
  for (const { id } of pending) await dropDeletionRequest(id, "sem_acompanhamento");
  return pending.length;
}

/**
 * Tarefa diária: apaga as contas cuja exclusão pedida pelo responsável já venceu. O pedido perde
 * efeito, com aviso à pessoa, se ela fez 18 anos no meio do prazo ou se quem pediu não acompanha
 * mais a conta (vínculo encerrado, conta suspensa ou excluída).
 */
export async function purgeScheduledDeletions(now = new Date()): Promise<{ deleted: number; cancelled: number }> {
  const guardian = alias(users, "responsavel");
  const due = await db
    .select({ id: users.id, birthDate: users.birthDate, guardianId: guardian.id })
    .from(users)
    .leftJoin(guardianLinks, and(eq(guardianLinks.teenId, users.id), eq(guardianLinks.guardianId, users.deletionRequestedBy), eq(guardianLinks.status, "ativo")))
    .leftJoin(guardian, and(eq(guardian.id, guardianLinks.guardianId), isNull(guardian.suspendedAt)))
    .where(lte(users.deletionScheduledFor, now));
  const date = zonedNow("America/Sao_Paulo", now).date;
  const adults = due.filter((u) => !isMinorOrUnknown(ageOn(u.birthDate, date))).map((u) => u.id);
  const orphans = due.filter((u) => !u.guardianId && !adults.includes(u.id)).map((u) => u.id);
  const minors = due.filter((u) => u.guardianId && !adults.includes(u.id)).map((u) => u.id);
  for (const id of adults) await dropDeletionRequest(id, "maioridade");
  for (const id of orphans) await dropDeletionRequest(id, "sem_acompanhamento");
  for (const id of minors) await disconnectGoogle(id).catch(() => {});
  const deleted = minors.length > 0 ? (await db.delete(users).where(inArray(users.id, minors)).returning({ id: users.id })).length : 0;
  return { deleted, cancelled: adults.length + orphans.length };
}

/** Tarefa diária: encerra os vínculos de quem completou 18 anos (a supervisão termina na maioridade). */
export async function endLinksAtAdulthood(now = new Date()): Promise<number> {
  const active = await db
    .select({ id: guardianLinks.id, teenId: guardianLinks.teenId, birthDate: users.birthDate })
    .from(guardianLinks)
    .innerJoin(users, eq(users.id, guardianLinks.teenId))
    .where(eq(guardianLinks.status, "ativo"));
  const date = zonedNow("America/Sao_Paulo", now).date;
  const ended = active.filter((l) => !isMinorOrUnknown(ageOn(l.birthDate, date)));
  if (ended.length === 0) return 0;
  await db.update(guardianLinks).set({ status: "encerrado", endedAt: now, endedBy: "maioridade" }).where(inArray(guardianLinks.id, ended.map((l) => l.id)));
  for (const teenId of new Set(ended.map((l) => l.teenId))) await logEvent(teenId, null, "vinculo_encerrado", { motivo: "maioridade" });
  return ended.length;
}

/* ------------------------------- Tempo de uso ------------------------------ */

/**
 * Soma minutos de uso (só de menores, que é o que o responsável vê). Conta no máximo o que passou desde a última soma,
 * com 10 segundos de tolerância: duas abas abertas juntas não somam em dobro. `null`: a conta não é de menor.
 */
export async function recordUsage(userId: string, minutes: number, now = new Date()): Promise<boolean | null> {
  if (!(await isMinorAccount(userId))) return null;
  const date = zonedNow("America/Sao_Paulo", now).date;
  const passed = sql`floor((extract(epoch from ${now}::timestamptz - ${usageMinutes.lastPingAt}) + 10) / 60)`;
  const counted = await db
    .insert(usageMinutes)
    .values({ userId, date, minutes, lastPingAt: now })
    .onConflictDoUpdate({
      target: [usageMinutes.userId, usageMinutes.date],
      set: { minutes: sql`${usageMinutes.minutes} + least(${minutes}, coalesce(${passed}, ${minutes}))::int`, lastPingAt: now },
      setWhere: sql`coalesce(${passed}, 1) >= 1`,
    })
    .returning({ userId: usageMinutes.userId });
  return counted.length > 0;
}

/** A conta tem responsável vinculado (para o aviso visível de supervisão ativa, ECA Digital art. 17, III). */
export async function isSupervised(teenId: string): Promise<boolean> {
  const [row] = await db.select({ n: count() }).from(guardianLinks).where(and(eq(guardianLinks.teenId, teenId), eq(guardianLinks.status, "ativo")));
  return (row?.n ?? 0) > 0;
}

/** Minutos de hoje e o aviso combinado com o responsável (para o aviso gentil no app). */
export async function todayUsage(userId: string, now = new Date()): Promise<{ minutes: number; limit: number | null }> {
  const date = zonedNow("America/Sao_Paulo", now).date;
  const [[row], controls] = await Promise.all([
    db.select({ minutes: usageMinutes.minutes }).from(usageMinutes).where(and(eq(usageMinutes.userId, userId), eq(usageMinutes.date, date))).limit(1),
    controlsFor(userId),
  ]);
  return { minutes: row?.minutes ?? 0, limit: controls.dailyLimitMin };
}

export async function usageByDay(userId: string, days = 7, now = new Date()): Promise<Array<{ date: string; minutes: number }>> {
  const end = zonedNow("America/Sao_Paulo", now).date;
  const start = addDays(end, -(days - 1));
  const rows = await db.select({ date: usageMinutes.date, minutes: usageMinutes.minutes }).from(usageMinutes).where(and(eq(usageMinutes.userId, userId), gte(usageMinutes.date, start)));
  const map = new Map(rows.map((r) => [r.date, r.minutes]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(start, i);
    return { date, minutes: map.get(date) ?? 0 };
  });
}

/* ----------------------------- Visão do painel ----------------------------- */

/** O que o painel mostra de um adolescente: só o necessário para supervisionar. */
export async function teenOverview(guardianId: string, linkId: string) {
  const link = await guardianLink(guardianId, linkId);
  if (!link) return null;
  const now = new Date();
  const [teen, controls, links, [google], usage, events, guardians] = await Promise.all([
    accountOf(link.teenId),
    controlsFor(link.teenId),
    db
      .select({ id: shareLinks.id, label: shareLinks.label, createdAt: shareLinks.createdAt, expiresAt: shareLinks.expiresAt, lastUsedAt: shareLinks.lastUsedAt })
      .from(shareLinks)
      .where(and(eq(shareLinks.userId, link.teenId), isNull(shareLinks.revokedAt), sql`${shareLinks.expiresAt} > ${now}`))
      .orderBy(desc(shareLinks.createdAt)),
    db.select({ userId: googleAccounts.userId }).from(googleAccounts).where(eq(googleAccounts.userId, link.teenId)).limit(1),
    usageByDay(link.teenId, 7, now),
    recentEvents(link.teenId, 10),
    activeGuardians(link.teenId),
  ]);
  if (!teen) return null;
  const teenFirst = teen.name.split(" ")[0] ?? teen.name;
  return {
    linkId: link.linkId,
    since: link.since,
    teen: { firstName: teen.name.split(" ")[0] ?? teen.name, age: ageOn(teen.birthDate, today()), deletionScheduledFor: teen.deletionScheduledFor },
    controls,
    shareLinks: links,
    googleConnected: Boolean(google),
    usage,
    events: events.map(({ actorId, ...e }) => ({ ...e, actor: actorId === guardianId ? "Você" : actorId === link.teenId ? teenFirst : actorId ? "Outro responsável" : "Automático" })),
    guardians: guardians.map((g) => ({ ...g, you: g.linkId === link.linkId })),
  };
}

async function recentEvents(teenId: string, limit: number) {
  return db
    .select({ id: familyEvents.id, action: familyEvents.action, details: familyEvents.details, createdAt: familyEvents.createdAt, actorId: familyEvents.actorId })
    .from(familyEvents)
    .where(eq(familyEvents.teenId, teenId))
    .orderBy(desc(familyEvents.createdAt))
    .limit(limit);
}

/** Para o adolescente: quem acompanha, permissões aplicadas, histórico e o tempo de hoje. */
export async function teenFamilyView(teenId: string) {
  const [guardians, controls, events, usage, actors] = await Promise.all([
    activeGuardians(teenId),
    controlsFor(teenId),
    recentEvents(teenId, 5),
    usageByDay(teenId, 1),
    db
      .select({ id: users.id, name: users.name })
      .from(guardianLinks)
      .innerJoin(users, eq(users.id, guardianLinks.guardianId))
      .where(eq(guardianLinks.teenId, teenId)),
  ]);
  const names = new Map(actors.map((a) => [a.id, a.name.split(" ")[0] ?? a.name]));
  return {
    guardians,
    controls,
    events: events.map(({ actorId, ...e }) => ({ ...e, actor: actorId === teenId ? "Você" : actorId ? (names.get(actorId) ?? "Responsável") : "Automático" })),
    todayMinutes: usage[0]?.minutes ?? 0,
  };
}

/**
 * O adolescente convida o responsável (o e-mail informado no cadastro) para o painel da família.
 * O convite só funciona para quem abrir o link enviado a esse e-mail.
 */
export async function inviteGuardian(teen: { id: string; name: string }): Promise<Result<{ to: string }>> {
  const account = await accountOf(teen.id);
  if (!account || !isMinorOrUnknown(ageOn(account.birthDate, today()))) return fail("O painel da família é só para contas de menores de 18 anos.");
  const email = account.guardianEmail?.toLowerCase();
  if (!email) return fail("Informe primeiro o e-mail do seu responsável (Ajustes › Perfil).");
  const linked = await db
    .select({ email: users.email })
    .from(guardianLinks)
    .innerJoin(users, eq(users.id, guardianLinks.guardianId))
    .where(and(eq(guardianLinks.teenId, teen.id), eq(guardianLinks.status, "ativo")));
  if (linked.some((g) => g.email.toLowerCase() === email)) return fail("Esse responsável já acompanha a sua conta.");
  // Com alguém já vinculado, o outro responsável é convidado por quem acompanha (no painel).
  if (linked.length > 0) return fail("Sua conta já tem responsável vinculado. Para incluir outro, quem acompanha pode convidar pelo painel da família.");
  const sent = await sendFamilyInvite({ id: teen.id, name: teen.name }, email);
  if (!sent.ok) return fail(sent.reason === "rate_limited" ? "Muitos envios para este e-mail. Aguarde uma hora." : "Não foi possível enviar o convite agora. Tente mais tarde.");
  await logEvent(teen.id, teen.id, "convite_enviado", { para: maskGuardianEmail(email) });
  return ok({ to: maskGuardianEmail(email) });
}

/** Portabilidade (LGPD): os dados da supervisão ligados à própria conta, como adolescente ou como responsável. */
export async function familyExport(userId: string) {
  const [guardians, followed, [controls], usage, events] = await Promise.all([
    db
      .select({ name: users.name, status: guardianLinks.status, createdAt: guardianLinks.createdAt, endedAt: guardianLinks.endedAt })
      .from(guardianLinks)
      .innerJoin(users, eq(users.id, guardianLinks.guardianId))
      .where(eq(guardianLinks.teenId, userId)),
    db
      .select({ name: users.name, status: guardianLinks.status, createdAt: guardianLinks.createdAt, endedAt: guardianLinks.endedAt })
      .from(guardianLinks)
      .innerJoin(users, eq(users.id, guardianLinks.teenId))
      .where(eq(guardianLinks.guardianId, userId)),
    db
      .select({ allowProfessionals: teenControls.allowProfessionals, allowGoogleCalendar: teenControls.allowGoogleCalendar, allowPurchases: teenControls.allowPurchases, dailyLimitMin: teenControls.dailyLimitMin, updatedAt: teenControls.updatedAt })
      .from(teenControls)
      .where(eq(teenControls.teenId, userId)),
    db.select({ date: usageMinutes.date, minutes: usageMinutes.minutes }).from(usageMinutes).where(eq(usageMinutes.userId, userId)).orderBy(asc(usageMinutes.date)),
    db.select({ action: familyEvents.action, details: familyEvents.details, createdAt: familyEvents.createdAt }).from(familyEvents).where(eq(familyEvents.teenId, userId)).orderBy(asc(familyEvents.createdAt)),
  ]);
  return {
    guardians,
    followedAccounts: followed.map((f) => ({ ...f, name: f.name.split(" ")[0] ?? f.name })),
    controls: controls ?? null,
    usageMinutesByDay: usage,
    events,
  };
}

/** Quantos adolescentes cada conta acompanha (para mostrar o atalho do painel a adultos). */
export async function guardianLinkCount(userId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(guardianLinks).where(and(eq(guardianLinks.guardianId, userId), eq(guardianLinks.status, "ativo")));
  return row?.n ?? 0;
}

/** Contas de responsável ligadas a uma lista de adolescentes (para o painel administrativo). */
export async function guardiansOfTeens(teenIds: string[]) {
  if (teenIds.length === 0) return [];
  return db.select({ teenId: guardianLinks.teenId, guardianId: guardianLinks.guardianId, status: guardianLinks.status }).from(guardianLinks).where(inArray(guardianLinks.teenId, teenIds));
}

export const FAMILY_EVENT_LABEL: Record<string, string> = {
  vinculo_criado: "Responsável vinculado",
  vinculo_encerrado: "Responsável deixou de acompanhar",
  permissoes: "Permissões alteradas",
  links_revogados: "Links de profissionais revogados",
  google_desconectado: "Google Agenda desconectado",
  exclusao_pedida: "Exclusão da conta pedida",
  exclusao_cancelada: "Exclusão da conta cancelada",
  convite_enviado: "Convite para o painel enviado",
};

/** Texto curto com o que mudou num evento (para o histórico). */
export function familyEventDetail(action: string, details: Record<string, unknown>): string | null {
  if (action === "permissoes" && Array.isArray(details.changes)) return details.changes.join("; ");
  if (action === "links_revogados" && typeof details.revoked === "number") return `${details.revoked} ${details.revoked === 1 ? "link" : "links"}`;
  if (action === "convite_enviado" && typeof details.para === "string") return `para ${details.para}`;
  if (details.motivo === "maioridade") return "18 anos completos";
  if (details.motivo === "sem_acompanhamento") return "quem pediu não acompanha mais a conta";
  return null;
}
