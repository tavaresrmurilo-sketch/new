import { eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { adminAuditLog, cronRuns, emailLog, errorLog, habits, users } from "@/lib/db/schema";
import { dailyCleanup, E2E_ACCOUNT_NAME } from "@/lib/reminders-runner";
import { createUser } from "./helpers";

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
const daysAgo = (d: number) => hoursAgo(d * 24);

afterEach(() => vi.unstubAllEnvs());

describe("limpeza diária", () => {
  it("registros de operação vencidos saem, menos durante a apuração de um incidente", async () => {
    const tag = `prazo-${Date.now().toString(36)}`;
    const records = async (age: (days: number) => Date) => {
      await db.insert(errorLog).values({ source: tag, message: "x", createdAt: age(30) });
      await db.insert(cronRuns).values({ job: tag, status: "ok", startedAt: age(30) });
      await db.insert(emailLog).values({ kind: "codigo", toHash: tag, provider: "brevo", status: "enviado", createdAt: age(90) });
      await db.insert(adminAuditLog).values({ action: tag, createdAt: age(365) });
    };
    const left = async () =>
      (
        await Promise.all([
          db.select({ id: errorLog.id }).from(errorLog).where(eq(errorLog.source, tag)),
          db.select({ id: cronRuns.id }).from(cronRuns).where(eq(cronRuns.job, tag)),
          db.select({ id: emailLog.id }).from(emailLog).where(eq(emailLog.toHash, tag)),
          db.select({ id: adminAuditLog.id }).from(adminAuditLog).where(eq(adminAuditLog.action, tag)),
        ])
      ).map((rows) => rows.length);
    await records((limit) => daysAgo(limit + 1));
    await records((limit) => daysAgo(limit - 1));
    vi.stubEnv("RETENTION_HOLD_UNTIL", new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
    await dailyCleanup();
    expect(await left()).toEqual([2, 2, 2, 2]);
    vi.stubEnv("RETENTION_HOLD_UNTIL", "2020-01-01");
    await dailyCleanup();
    expect(await left()).toEqual([1, 1, 1, 1]);
    await db.delete(errorLog).where(eq(errorLog.source, tag));
    await db.delete(emailLog).where(eq(emailLog.toHash, tag));
  });

  it("remove só contas órfãs dos testes automáticos (padrão exato, mais de 6 horas)", async () => {
    const orphan = await createUser({ signup: { name: E2E_ACCOUNT_NAME, email: `e2e.${Date.now().toString(36)}a@example.com` }, onboarding: { name: E2E_ACCOUNT_NAME } });
    const recent = await createUser({ signup: { name: E2E_ACCOUNT_NAME, email: `e2e.${Date.now().toString(36)}b@example.com` }, onboarding: { name: E2E_ACCOUNT_NAME } });
    const sameName = await createUser({ signup: { name: E2E_ACCOUNT_NAME, email: `alex.${Date.now().toString(36)}@example.com` }, onboarding: { name: E2E_ACCOUNT_NAME } });
    const realName = await createUser({ signup: { name: "Pessoa Real", email: `e2e.${Date.now().toString(36)}c@example.com` }, onboarding: { name: "Pessoa Real" } });
    await db
      .update(users)
      .set({ createdAt: hoursAgo(7) })
      .where(inArray(users.id, [orphan.id, sameName.id, realName.id]));
    await db.update(users).set({ createdAt: hoursAgo(2) }).where(eq(users.id, recent.id));
    expect((await db.select().from(habits).where(eq(habits.userId, orphan.id))).length).toBeGreaterThan(0);

    await dailyCleanup();

    const left = new Set((await db.select({ id: users.id }).from(users).where(inArray(users.id, [orphan.id, recent.id, sameName.id, realName.id]))).map((u) => u.id));
    expect(left.has(orphan.id)).toBe(false);
    expect(left.has(recent.id)).toBe(true);
    expect(left.has(sameName.id)).toBe(true);
    expect(left.has(realName.id)).toBe(true);
    // Os dados da conta removida vão junto (exclusão em cascata).
    expect(await db.select().from(habits).where(eq(habits.userId, orphan.id))).toEqual([]);
  });
});
