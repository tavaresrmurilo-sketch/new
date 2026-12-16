import { describe, expect, it } from "vitest";
import { achievements, xpFrom, type Totals } from "@/lib/gamification/engine";
import { decideReferral, emailIdentity, normalizeReferralCode, REFERRAL_RULES, referralCodeFrom } from "@/lib/referral-rules";

const zero: Totals = { workoutDays: 0, mobilityDays: 0, restDays: 0, waterDays: 0, habitChecks: 0, checkins: 0, sleepLogs: 0, diaryDays: 0, records: 0, validReferrals: 0 };

describe("código de convite", () => {
  it("8 símbolos sem os que se confundem (I, O, 0, 1)", () => {
    const code = referralCodeFrom(Uint8Array.from([0, 31, 32, 63, 200, 255, 7, 8]));
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(code).toHaveLength(8);
    for (let i = 0; i < 200; i++) {
      const random = referralCodeFrom(crypto.getRandomValues(new Uint8Array(8)));
      expect(random).not.toMatch(/[IO01]/);
    }
  });

  it("aceita o código digitado em minúsculas, com espaços ou hífen; recusa o resto", () => {
    expect(normalizeReferralCode("abcd-efgh")).toBe("ABCDEFGH");
    expect(normalizeReferralCode(" k7m2 p9qz ")).toBe("K7M2P9QZ");
    expect(normalizeReferralCode("ABCDEFG")).toBeNull();
    expect(normalizeReferralCode("ABCDEFGI")).toBeNull(); // I não existe no alfabeto
    expect(normalizeReferralCode("ABCDEF01")).toBeNull();
    expect(normalizeReferralCode("<script>")).toBeNull();
    expect(normalizeReferralCode(undefined)).toBeNull();
  });
});

describe("variações do mesmo e-mail", () => {
  it("Gmail ignora pontos e +etiqueta; outros provedores só a etiqueta", () => {
    expect(emailIdentity("Joao.Silva+teste@gmail.com")).toBe("joaosilva@gmail.com");
    expect(emailIdentity("joaosilva@googlemail.com")).toBe("joaosilva@gmail.com");
    expect(emailIdentity("maria.souza+app@outlook.com")).toBe("maria.souza@outlook.com");
    expect(emailIdentity("maria.souza@outlook.com")).not.toBe(emailIdentity("mariasouza@outlook.com"));
  });
});

describe("quando um convite vale", () => {
  const created = new Date("2026-12-01T12:00:00Z");
  const day = (n: number) => new Date(created.getTime() + n * 86_400_000);

  it("vale com a configuração inicial concluída e uso em 2 dias diferentes", () => {
    expect(decideReferral({ createdAt: created, now: day(3), onboarded: true, activeDays: 2 })).toEqual({ status: "valida" });
    expect(decideReferral({ createdAt: created, now: day(3), onboarded: true, activeDays: 1 })).toEqual({ status: "pendente" });
    expect(decideReferral({ createdAt: created, now: day(3), onboarded: false, activeDays: 5 })).toEqual({ status: "pendente" });
  });

  it("sem uso no prazo, deixa de valer", () => {
    expect(decideReferral({ createdAt: created, now: day(REFERRAL_RULES.windowDays + 1), onboarded: true, activeDays: 1 })).toEqual({ status: "invalida", reason: "sem_uso" });
    expect(decideReferral({ createdAt: created, now: day(REFERRAL_RULES.windowDays - 1), onboarded: false, activeDays: 0 }).status).toBe("pendente");
  });
});

describe("conquistas por convites", () => {
  it("1, 3 e 10 convites que valeram; convidar não dá XP", () => {
    const at = (n: number) => achievements({ ...zero, validReferrals: n }, new Map(), "2026-12-01", "2026-12-13").filter((a) => a.icon === "gift");
    expect(at(0).map((a) => a.unlocked)).toEqual([false, false, false]);
    expect(at(1).map((a) => a.unlocked)).toEqual([true, false, false]);
    expect(at(3).map((a) => a.unlocked)).toEqual([true, true, false]);
    expect(at(12).map((a) => a.unlocked)).toEqual([true, true, true]);
    expect(at(2).find((a) => a.key === "convite_3")).toMatchObject({ current: 2, target: 3 });
    expect(xpFrom({ ...zero, validReferrals: 50 })).toBe(0);
  });
});
