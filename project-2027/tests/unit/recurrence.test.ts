import { describe, expect, it } from "vitest";
import { occurrencesInRange, occursOn, toRRule, type RecurringLike } from "@/lib/recurrence";

const base: RecurringLike = { date: "2026-12-07", recurrence: "none", recurrenceDays: [], recurrenceUntil: null, exceptions: [] };

describe("recorrência de compromissos", () => {
  it("evento único acontece só na própria data", () => {
    expect(occursOn(base, "2026-12-07")).toBe(true);
    expect(occursOn(base, "2026-12-08")).toBe(false);
    expect(occurrencesInRange(base, "2026-12-01", "2026-12-31")).toEqual(["2026-12-07"]);
  });

  it("semanal usa os dias escolhidos e respeita exceções e data final", () => {
    const ev = { ...base, recurrence: "weekly", recurrenceDays: [1, 3], recurrenceUntil: "2026-12-20", exceptions: ["2026-12-09"] };
    expect(occurrencesInRange(ev, "2026-12-01", "2026-12-31")).toEqual(["2026-12-07", "2026-12-14", "2026-12-16"]);
  });

  it("semanal sem dias escolhidos repete no dia da semana da data inicial", () => {
    const ev = { ...base, recurrence: "weekly" };
    expect(occurrencesInRange(ev, "2026-12-01", "2026-12-21")).toEqual(["2026-12-07", "2026-12-14", "2026-12-21"]);
  });

  it("dias úteis pulam fim de semana; mensal repete no mesmo dia", () => {
    const weekdays = { ...base, recurrence: "weekdays" };
    expect(occurrencesInRange(weekdays, "2026-12-11", "2026-12-14")).toEqual(["2026-12-11", "2026-12-14"]);
    const monthly = { ...base, recurrence: "monthly" };
    expect(occurrencesInRange(monthly, "2026-12-01", "2027-02-28")).toEqual(["2026-12-07", "2027-01-07", "2027-02-07"]);
  });

  it("não acontece antes do início", () => {
    expect(occursOn({ ...base, recurrence: "daily" }, "2026-12-06")).toBe(false);
  });

  it("gera regra RRULE para o Google Agenda", () => {
    expect(toRRule({ ...base, recurrence: "weekly", recurrenceDays: [3, 1], recurrenceUntil: "2027-01-31", exceptions: ["2026-12-09"] })).toEqual([
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270131T235959Z",
      "EXDATE;VALUE=DATE:20261209",
    ]);
    expect(toRRule(base)).toEqual([]);
  });
});
