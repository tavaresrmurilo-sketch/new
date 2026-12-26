import { describe, expect, it, vi } from "vitest";
import { zonedNow } from "@/lib/dates";
import { decimalText } from "@/lib/number";

describe("números e fusos sem montar um formatador por chamada", () => {
  it("escreve igual a toLocaleString, em qualquer número de casas", () => {
    for (const digits of [0, 1, 2]) {
      for (const v of [0, -0, 0.004, 0.05, 1, 1.25, 2.5, 9.995, 57.5, 999.99, 1000, 1234.5, 25760, 1e7, -3.75, -0.04, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(decimalText(v, digits)).toBe(v.toLocaleString("pt-BR", { maximumFractionDigits: digits }));
      }
    }
    expect(decimalText(1234.5, 1)).toBe("1.234,5");
  });

  it("a hora de cada fuso continua certa ao alternar entre eles, inclusive na troca do horário de verão", () => {
    const zones = { "America/Sao_Paulo": ["2026-07-01", "09:30"], "America/New_York": ["2026-07-01", "08:30"], "Asia/Tokyo": ["2026-07-01", "21:30"], UTC: ["2026-07-01", "12:30"] };
    for (let i = 0; i < 2; i++) {
      for (const [tz, [date, time]] of Object.entries(zones)) expect(zonedNow(tz, new Date("2026-07-01T12:30:00Z"))).toMatchObject({ date, time });
    }
    expect(zonedNow("America/New_York", new Date("2026-12-01T12:30:00Z")).time).toBe("07:30");
  });

  it("um formatador serve todas as chamadas do mesmo fuso; fuso que não existe continua dando erro", () => {
    zonedNow("Europe/Lisbon");
    const build = vi.spyOn(Intl, "DateTimeFormat");
    for (let i = 0; i < 20; i++) zonedNow("Europe/Lisbon", new Date(Date.UTC(2026, 0, 1 + i)));
    expect(build).not.toHaveBeenCalled();
    expect(() => zonedNow("Lugar/Nenhum")).toThrow(RangeError);
    expect(() => zonedNow("Lugar/Nenhum")).toThrow(RangeError);
    build.mockRestore();
  });

  it("nomes de fuso escritos de muitos jeitos não ficam todos na memória", () => {
    const now = new Date("2026-07-01T12:30:00Z");
    const spelled = (i: number) => [..."europe/lisbon"].map((c, k) => ((i >> k) & 1 ? c.toUpperCase() : c)).join("");
    zonedNow("Europe/Lisbon", now);
    for (let i = 0; i < 120; i++) expect(zonedNow(spelled(i), now).time).toBe("13:30");
    const build = vi.spyOn(Intl, "DateTimeFormat");
    expect(zonedNow("Europe/Lisbon", now).time).toBe("13:30");
    expect(build).toHaveBeenCalledTimes(1);
    build.mockRestore();
  });
});
