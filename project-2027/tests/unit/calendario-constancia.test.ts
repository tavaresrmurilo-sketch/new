import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConsistencyCalendar } from "@/components/gamification/consistency-calendar";
import type { DayFacts } from "@/lib/gamification/engine";

const day = (facts: Partial<DayFacts>) => ({ workout: false, mobility: false, rest: false, water: false, habits: 0, checkin: false, sleepLogged: false, ...facts }) as DayFacts;

describe("calendário de constância", () => {
  it("cada dia tem a cor da intensidade dele (preenchimento do desenho, não fundo)", () => {
    const days = new Map([
      ["2026-12-21", day({ workout: true })],
      ["2026-12-22", day({ workout: true, water: true, habits: 2, checkin: true })],
    ]);
    const html = renderToStaticMarkup(createElement(ConsistencyCalendar, { days, start: "2026-12-21", today: "2026-12-23" }));
    const fills = [...html.matchAll(/<rect[^>]*style="fill:([^"]+)"/g)].map((m) => m[1]);
    expect(fills).toHaveLength(3);
    expect(new Set(fills).size).toBe(3);
    expect(html).not.toMatch(/<rect[^>]*style="background/);
    expect(html).toContain("2 dias com cuidado registrado");
  });
});
