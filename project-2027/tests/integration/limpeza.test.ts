import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { habits, users } from "@/lib/db/schema";
import { dailyCleanup, E2E_ACCOUNT_NAME } from "@/lib/reminders-runner";
import { createUser } from "./helpers";

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

describe("limpeza diária", () => {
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
