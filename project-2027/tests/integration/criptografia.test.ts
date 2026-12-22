import { randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as exportData } from "@/app/api/export/route";
import { currentKeyId, dataKeyProblem, ENVELOPE_PREFIX, openRow, openRows, PROTECTED_COLUMNS, sealFor } from "@/lib/data-crypto";
import { convertProtectedData, encryptionStatus } from "@/lib/data-crypto-job";
import { getJournal } from "@/lib/data/sports";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { bodyColumns, HEALTH_GROUPS, openSleep, sleepColumns } from "@/lib/health-numbers";
import { recordAnnouncement } from "@/lib/notifications";
import { getTicket } from "@/lib/support";
import { actAs, createUser, today, type TestUser } from "./helpers";

/**
 * Criptografia no banco de verdade: cifrar, trocar de chave e desfazer sem perder nem alterar um
 * único valor, em todas as colunas protegidas e com as linhas dos outros testes misturadas.
 */
const saved = { mode: process.env.DATA_ENCRYPTION, key: process.env.DATA_ENCRYPTION_KEY, old: process.env.DATA_ENCRYPTION_KEYS_OLD };
const FIRST = saved.key!;
const SECOND = randomBytes(32).toString("base64");
const SECRET = "SEGREDO-VISIVEL";
let ana: TestUser;
let bia: TestUser;

function configure(mode: string, key = FIRST, old = "") {
  process.env.DATA_ENCRYPTION = mode;
  process.env.DATA_ENCRYPTION_KEY = key;
  process.env.DATA_ENCRYPTION_KEYS_OLD = old;
}

const TABLES = [...new Set(PROTECTED_COLUMNS.map((c) => c.table))];

/** Cópia crua das tabelas protegidas, linha por linha, como está no disco. */
async function rawDump(): Promise<Record<string, Array<Record<string, unknown>>>> {
  const out: Record<string, Array<Record<string, unknown>>> = {};
  for (const table of TABLES) out[table] = (await db.execute<{ row: Record<string, unknown> }>(sql.raw(`select to_jsonb(x) as row from "${table}" x order by to_jsonb(x)->>'id', to_jsonb(x)->>'user_id'`))).rows.map((r) => r.row);
  return out;
}

/** Só as colunas que a criptografia não pode tocar (datas inclusive). */
function untouched(dump: Awaited<ReturnType<typeof rawDump>>) {
  return Object.fromEntries(
    Object.entries(dump).map(([table, rows]) => {
      const mine = new Set([
        ...PROTECTED_COLUMNS.filter((c) => c.table === table).map((c) => c.column),
        ...HEALTH_GROUPS.filter((g) => g.table === table).flatMap((g) => g.fields.map((f) => f.column)),
      ]);
      return [table, rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !mine.has(k))))];
    }),
  );
}

async function exportOf(user: TestUser): Promise<Record<string, unknown>> {
  actAs(user);
  const res = await exportData();
  expect(res.status).toBe(200);
  const data = (await res.json()) as Record<string, unknown>;
  delete data.exportedAt;
  delete data.usage; // A própria exportação conta como uso.
  return sorted(data) as Record<string, unknown>;
}

/** A conversão regrava as linhas, e o Postgres não garante a ordem delas sem ORDER BY. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(sorted);
    return items.every((i) => i && typeof i === "object" && !Array.isArray(i)) ? items.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)) : items;
  }
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sorted(v)])) : value;
}

/** Uma linha preenchida em cada tabela protegida. */
async function fill(user: TestUser) {
  const uid = user.id;
  const seal = sealFor(uid);
  const s = (what: string) => `${SECRET} ${what} 😣 "aspas" 'simples' \\ barra\nlinha`;
  const d = today();
  await db
    .update(t.profiles)
    .set({ limitations: seal(s("limitação")), allergies: [s("alergia"), "amendoim"], weightKg: 72.4, heightCm: 178 })
    .where(eq(t.profiles.userId, uid));
  await db.update(t.users).set({ guardianEmail: `${SECRET}@responsavel.test` }).where(eq(t.users.id, uid));
  await db.insert(t.emailTokens).values({ userId: uid, purpose: "senha", tokenHash: `cripto-${uid}`, email: `${SECRET}@link.test`, expiresAt: new Date(Date.now() + 86_400_000) });
  await db.insert(t.oauthAccounts).values({ userId: uid, provider: "google", subject: `cripto-${uid}`, email: `${SECRET}@login.test` });
  await db.insert(t.googleAccounts).values({ userId: uid, email: `${SECRET}@agenda.test`, refreshTokenEnc: "x" });
  await db.insert(t.journalEntries).values([
    { userId: uid, date: d, title: seal(s("título do diário")), content: seal(s("diário")), tags: seal([s("tag"), "b, c", ""]) },
    { userId: uid, date: d, title: null, content: seal("só conteúdo") },
  ]);
  await db.insert(t.sleepLogs).values({ userId: uid, date: d, bedtime: "23:00", wakeTime: "07:00", durationMin: 480, notes: seal(s("sono")) });
  await db.insert(t.wellnessCheckins).values({ userId: uid, date: d, energy: 3, soreness: 2, mood: 4, stress: 1, painNotes: seal(s("dor")), notes: seal(s("check-in")) });
  await db.insert(t.restDays).values({ userId: uid, date: d, notes: seal(s("descanso")) });
  await db.insert(t.aiMemories).values({ userId: uid, content: seal(s("memória")) });
  const [conv] = await db.insert(t.aiConversations).values({ userId: uid, title: seal(s("conversa")) }).returning({ id: t.aiConversations.id });
  await db.insert(t.aiConversations).values({ userId: uid });
  await db.insert(t.aiMessages).values([
    { conversationId: conv!.id, userId: uid, role: "user", content: seal(s("pergunta")) },
    { conversationId: conv!.id, userId: uid, role: "assistant", content: seal(s("resposta")), actions: seal([{ id: "1", type: "tarefa", summary: s("ação"), status: "pendente" }] as never) },
  ]);
  await db.insert(t.aiPendingActions).values({ userId: uid, conversationId: conv!.id, type: "tarefa", payload: seal({ title: s("proposta"), nested: { n: 1, vazio: null } }), summary: seal(s("resumo")), result: seal(s("resultado")) });
  const [ticket] = await db.insert(t.supportTickets).values({ userId: uid, kind: "suporte", subject: seal(s("assunto")) }).returning({ id: t.supportTickets.id });
  await db.insert(t.supportMessages).values({ ticketId: ticket!.id, author: "usuario", authorId: uid, body: seal(s("mensagem")) });
  await db.insert(t.tasks).values({ userId: uid, title: s("tarefa"), notes: s("nota da tarefa") });
  await db.insert(t.meals).values({ userId: uid, date: d, slot: "almoco", title: "Almoço", notes: s("nota da refeição") });
  await db.insert(t.events).values({ userId: uid, title: s("compromisso"), date: d, location: s("local"), notes: s("nota") });
  await db.insert(t.habits).values({ userId: uid, name: s("hábito") });
  await db.insert(t.goals).values({ userId: uid, title: s("meta"), description: s("descrição") });
  await db.insert(t.notifications).values({ userId: uid, category: "suporte", title: s("aviso"), body: s("corpo"), url: "/hoje", dedupeKey: `cripto:${uid}` });
  await db.insert(t.snoozedReminders).values({ userId: uid, title: s("adiado"), body: s("corpo adiado"), url: "/hoje", sendAt: new Date(Date.now() + 86_400_000) });
  const [plan] = await db.insert(t.workoutPlans).values({ userId: uid, name: "Ficha", notes: s("ficha") }).returning({ id: t.workoutPlans.id });
  const [exercise] = await db.select({ id: t.exercises.id }).from(t.exercises).limit(1);
  await db.insert(t.workoutPlanExercises).values({ planId: plan!.id, exerciseId: exercise!.id, notes: s("exercício") });
  await db.insert(t.workoutSessions).values({ userId: uid, planName: "Treino", date: d, notes: s("sessão") });
  await db.insert(t.personalRecords).values({ userId: uid, name: "Supino", value: 40, date: d, notes: s("recorde") });
  const [comp] = await db.insert(t.competitions).values({ userId: uid, name: "Campeonato", startDate: d, notes: s("campeonato") }).returning({ id: t.competitions.id });
  await db.insert(t.competitionResults).values({ userId: uid, competitionId: comp!.id, event: "prova", notes: s("prova") });
  await db.insert(t.diveScores).values({ userId: uid, date: d, event: "prova", diveCode: "101", difficulty: 1.5, totalScore: 30, notes: s("nota de prova") });
  await db.insert(t.qualifyingStandards).values({ userId: uid, competition: "x", event: "y", requiredScore: 1, notes: s("índice") });
  await db.insert(t.appRatings).values({ userId: uid, score: 5, comment: s("avaliação") });
  return ticket!.id;
}

let ticketId: string;

beforeAll(async () => {
  ana = await createUser();
  bia = await createUser();
  configure("");
  ticketId = await fill(ana);
  await fill(bia);
});

afterAll(() => {
  process.env.DATA_ENCRYPTION = saved.mode;
  process.env.DATA_ENCRYPTION_KEY = saved.key;
  process.env.DATA_ENCRYPTION_KEYS_OLD = saved.old;
});

describe("conversão reversível dos dados existentes", () => {
  it("o preparo cobre todas as colunas protegidas", async () => {
    for (const c of PROTECTED_COLUMNS) {
      if (HEALTH_GROUPS.some((g) => g.table === c.table && g.column === c.column)) continue; // Números: conferidos abaixo.
      const found = await db.execute(sql.raw(`select 1 from "${c.table}" where "${c.column}"::text like '%${SECRET}%' limit 1`));
      expect(found.rowCount, `${c.table}.${c.column}`).toBe(1);
    }
  });

  it("cifra tudo, troca de chave e desfaz sem alterar um único valor", async () => {
    // Ponto de partida: tudo em texto comum (inclui o que os outros testes já tinham cifrado).
    configure("desfazer");
    expect(await convertProtectedData()).toMatchObject({ mode: "desfazer", failed: 0, pending: 0 });
    const plain = await rawDump();
    expect(JSON.stringify(plain)).not.toContain(ENVELOPE_PREFIX);
    const exported = { ana: await exportOf(ana), bia: await exportOf(bia) };
    expect(JSON.stringify(exported.ana)).toContain(SECRET);

    // Desligada: nada muda no banco.
    configure("");
    expect(await convertProtectedData()).toMatchObject({ mode: "inativa", converted: 0 });
    expect(await rawDump()).toEqual(plain);

    // Ativa, com interrupções: tempo zero não converte nada e lotes pequenos continuam de onde pararam.
    configure("ativa");
    const paused = await convertProtectedData({ budgetMs: 0 });
    expect(paused).toMatchObject({ converted: 0, failed: 0 });
    expect(paused.pending).toBeGreaterThan(50);
    const partial = await convertProtectedData({ budgetMs: 60, batch: 1 });
    expect(partial.pending).toBeGreaterThan(0);
    // No meio do caminho o app lê os dois formatos.
    expect(await exportOf(ana)).toEqual(exported.ana);
    const done = await convertProtectedData({ batch: 7 });
    expect(done).toMatchObject({ mode: "ativa", failed: 0, pending: 0 });
    expect(partial.converted + done.converted).toBe(paused.pending);

    const encrypted = await rawDump();
    expect(JSON.stringify(encrypted)).not.toContain(SECRET);
    // Os números de saúde saíram das colunas comuns, em todas as linhas.
    for (const g of HEALTH_GROUPS) {
      expect(encrypted[g.table]!.some((r) => String(r[g.column]).startsWith(ENVELOPE_PREFIX)), g.table).toBe(true);
      for (const r of encrypted[g.table]!) expect(Object.fromEntries(g.fields.map((f) => [f.column, r[f.column]]))).toEqual(Object.fromEntries(g.fields.map((f) => [f.column, f.empty])));
    }
    expect(untouched(encrypted)).toEqual(untouched(plain));
    expect(await encryptionStatus()).toMatchObject({ mode: "ativa", plain: 0, encrypted: paused.pending });
    expect(await exportOf(ana)).toEqual(exported.ana);
    expect(await exportOf(bia)).toEqual(exported.bia);
    // Repetir não muda nada.
    expect(await convertProtectedData()).toMatchObject({ converted: 0, pending: 0 });
    expect(await rawDump()).toEqual(encrypted);

    // Troca de chave: a antiga continua disponível só para leitura e é aposentada no fim.
    const firstKid = currentKeyId()!;
    configure("ativa", SECOND, FIRST);
    const secondKid = currentKeyId()!;
    expect(await exportOf(ana)).toEqual(exported.ana);
    expect(await convertProtectedData()).toMatchObject({ converted: paused.pending, failed: 0, pending: 0 });
    expect((await encryptionStatus()).byKey).toEqual({ [secondKid]: paused.pending });
    const keys = new Map((await db.select().from(t.dataKeys)).map((k) => [k.kid, k]));
    expect(keys.get(firstKid)?.retiredAt).toBeInstanceOf(Date);
    expect(keys.get(secondKid)?.retiredAt).toBeNull();
    // Sem a chave antiga tudo continua abrindo.
    configure("ativa", SECOND);
    expect(await exportOf(ana)).toEqual(exported.ana);

    // Desfazer devolve o banco exatamente como era.
    configure("desfazer", SECOND);
    expect(await convertProtectedData()).toMatchObject({ converted: paused.pending, failed: 0, pending: 0 });
    expect(await rawDump()).toEqual(plain);
    expect(await exportOf(bia)).toEqual(exported.bia);

    // Volta para o estado dos demais testes.
    configure("ativa");
    expect(await convertProtectedData()).toMatchObject({ failed: 0, pending: 0 });
  });

  it("uma edição feita durante a conversão nunca se perde", async () => {
    configure("");
    const rows = await db
      .insert(t.journalEntries)
      .values(Array.from({ length: 60 }, (_, i) => ({ userId: ana.id, date: today(), content: sealFor(ana.id)(`original ${i}`) })))
      .returning({ id: t.journalEntries.id });
    configure("ativa");
    const edits = (async () => {
      for (let round = 1; round <= 3; round++) {
        await Promise.all(rows.map((r, i) => db.update(t.journalEntries).set({ content: sealFor(ana.id)(`edição ${round} de ${i}`) }).where(eq(t.journalEntries.id, r.id))));
      }
    })();
    const jobs = (async () => {
      for (let i = 0; i < 4; i++) expect((await convertProtectedData({ batch: 5 })).failed).toBe(0);
    })();
    await Promise.all([edits, jobs]);
    const after = new Map(openRows(ana.id, await db.select().from(t.journalEntries).where(eq(t.journalEntries.userId, ana.id))).map((r) => [r.id, r.content]));
    expect(rows.map((r) => after.get(r.id))).toEqual(rows.map((_, i) => `edição 3 de ${i}`));
    await db.delete(t.journalEntries).where(sql`${t.journalEntries.id} in (${sql.join(rows.map((r) => sql`${r.id}`), sql`, `)})`);
  });

  it("número gravado por uma versão anterior do app, com o lacre antigo na linha, não se perde", async () => {
    configure("ativa");
    const profileOf = async () => (await db.execute<{ weight_kg: number | null; height_cm: number | null; body_sealed: string | null }>(sql`select weight_kg, height_cm, body_sealed from profiles where user_id = ${ana.id}`)).rows[0]!;
    const before = await exportOf(ana);
    await db.update(t.profiles).set(bodyColumns(ana.id, { weightKg: 70, heightCm: 178 })).where(eq(t.profiles.userId, ana.id));
    // A versão anterior só conhece as colunas comuns.
    await db.execute(sql`update profiles set weight_kg = 71.5, height_cm = 179 where user_id = ${ana.id}`);
    expect((await exportOf(ana)).profile).toMatchObject({ weightKg: 71.5, heightCm: 179 });
    expect((await encryptionStatus()).plain).toBe(1);
    expect(await convertProtectedData()).toMatchObject({ converted: 1, failed: 0, pending: 0 });
    expect(await profileOf()).toMatchObject({ weight_kg: null, height_cm: null, body_sealed: expect.stringContaining(ENVELOPE_PREFIX) });
    expect((await exportOf(ana)).profile).toMatchObject({ weightKg: 71.5, heightCm: 179 });
    // Desfazer com as duas formas na linha: vale a gravação mais recente.
    await db.execute(sql`update profiles set weight_kg = 72.4, height_cm = 178 where user_id = ${ana.id}`);
    configure("desfazer");
    expect(await convertProtectedData()).toMatchObject({ failed: 0, pending: 0 });
    expect(await profileOf()).toEqual({ weight_kg: 72.4, height_cm: 178, body_sealed: null });
    configure("ativa");
    await convertProtectedData();
    expect(await exportOf(ana)).toEqual(before);
  });

  it("sono editado durante a conversão nunca se perde", async () => {
    configure("");
    const dates = Array.from({ length: 40 }, (_, i) => `2025-0${1 + Math.floor(i / 20)}-${String(1 + (i % 20)).padStart(2, "0")}`);
    const values = (round: number, i: number) => ({ bedtime: "22:00", wakeTime: "06:00", durationMin: 400 + i, quality: round });
    await db.insert(t.sleepLogs).values(dates.map((date, i) => ({ userId: ana.id, date, ...sleepColumns(ana.id, values(1, i)) })));
    configure("ativa");
    const edits = (async () => {
      for (let round = 2; round <= 4; round++) {
        await Promise.all(dates.map((date, i) => db.update(t.sleepLogs).set(sleepColumns(ana.id, values(round, i))).where(and(eq(t.sleepLogs.userId, ana.id), eq(t.sleepLogs.date, date)))));
      }
    })();
    const jobs = (async () => {
      for (let i = 0; i < 4; i++) expect((await convertProtectedData({ batch: 5 })).failed).toBe(0);
    })();
    await Promise.all([edits, jobs]);
    const mine = and(eq(t.sleepLogs.userId, ana.id), inArray(t.sleepLogs.date, dates));
    const after = new Map((await db.select().from(t.sleepLogs).where(mine)).map((r) => [r.date, openSleep(ana.id, r)]));
    expect(dates.map((d) => after.get(d))).toEqual(dates.map((_, i) => expect.objectContaining(values(4, i))));
    await db.delete(t.sleepLogs).where(mine);
  });

  it("valor adulterado fica como está, é contado e não derruba o resto", async () => {
    configure("ativa");
    const [row] = await db.insert(t.journalEntries).values({ userId: ana.id, date: today(), content: sealFor(ana.id)("intacto") }).returning({ id: t.journalEntries.id });
    await db.execute(sql`update journal_entries set content = left(content, length(content) - 6) || 'AAAAAA' where id = ${row!.id}`);
    const read = async () => (await db.execute<{ content: string }>(sql`select content from journal_entries where id = ${row!.id}`)).rows[0]!.content;
    const tampered = await read();
    configure("ativa", SECOND, FIRST);
    const result = await convertProtectedData();
    expect(result).toMatchObject({ failed: 1, pending: 1 });
    expect(await read()).toBe(tampered);
    // A chave antiga continua registrada como necessária: a publicação sem ela seria barrada.
    configure("ativa", SECOND);
    expect(dataKeyProblem(await db.select().from(t.dataKeys))).toMatch(/Falta no servidor a chave de dados/);
    await db.delete(t.journalEntries).where(eq(t.journalEntries.id, row!.id));
    configure("ativa", FIRST, SECOND);
    expect(await convertProtectedData()).toMatchObject({ failed: 0, pending: 0 });
  });
});

describe("isolamento pela chave de cada pessoa", () => {
  it("linha de outra pessoa não abre, mesmo que uma consulta errada a entregue", async () => {
    configure("ativa");
    const [entry] = await db.insert(t.journalEntries).values({ userId: ana.id, date: today(), content: sealFor(ana.id)("só da Ana") }).returning();
    const [fromDb] = await db.select().from(t.journalEntries).where(eq(t.journalEntries.id, entry!.id));
    expect(openRow(ana.id, fromDb!).content).toBe("só da Ana");
    expect(() => openRow(bia.id, fromDb!)).toThrow(/outra pessoa/);
    expect(() => JSON.stringify(fromDb)).toThrow(/Valor protegido/);
    // Nem trocando o dono direto no banco.
    await db.execute(sql`update journal_entries set user_id = ${bia.id} where id = ${entry!.id}`);
    await expect(getJournal(bia.id, 50)).rejects.toThrow(/Não foi possível abrir/);
    await db.delete(t.journalEntries).where(eq(t.journalEntries.id, entry!.id));
    expect((await getJournal(bia.id, 50)).length).toBeGreaterThan(0);
  });

  it("conteúdo colado de uma coluna em outra também não abre", async () => {
    await db.execute(sql`update sleep_logs set notes = (select content from journal_entries where user_id = ${ana.id} limit 1) where user_id = ${ana.id}`);
    const [row] = await db.select().from(t.sleepLogs).where(eq(t.sleepLogs.userId, ana.id));
    expect(() => openRow(ana.id, row!)).toThrow(/Não foi possível abrir/);
    await db.update(t.sleepLogs).set({ notes: null }).where(eq(t.sleepLogs.userId, ana.id));
  });

  it("solicitação de suporte abre para quem abriu, não para outra conta", async () => {
    expect((await getTicket(ana.id, ticketId))?.messageList[0]?.body).toContain(SECRET);
    expect(await getTicket(bia.id, ticketId)).toBeNull();
  });
});

describe("gravação em SQL puro", () => {
  it("comunicado em massa grava cifrado e chega legível", async () => {
    configure("ativa");
    const title = `Comunicado ${Date.now()}`;
    await recordAnnouncement({ id: crypto.randomUUID(), title, body: "Texto do comunicado", plans: ["free", "premium"] });
    const raw = (await db.execute<{ title: string }>(sql`select title from notifications where user_id = ${ana.id} and category = 'comunicados' order by created_at desc limit 1`)).rows[0];
    expect(raw?.title.startsWith(ENVELOPE_PREFIX)).toBe(true);
    const mine = await db.select().from(t.notifications).where(eq(t.notifications.userId, ana.id));
    expect(mine.some((n) => n.title === title && n.body === "Texto do comunicado")).toBe(true);
    await db.delete(t.notifications).where(eq(t.notifications.category, "comunicados"));
  });
});
