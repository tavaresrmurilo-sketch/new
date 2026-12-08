import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  diffDays,
  formatDateLong,
  formatDuration,
  greeting,
  isValidDate,
  isValidTime,
  minutesToTime,
  monthGrid,
  relativeDayLabel,
  sleepDurationMinutes,
  startOfWeek,
  timeToMinutes,
  weekdayOf,
  zonedNow,
  zonedToUtc,
} from "@/lib/dates";

describe("datas no formato YYYY-MM-DD", () => {
  it("soma dias atravessando meses e anos", () => {
    expect(addDays("2026-12-05", 1)).toBe("2026-12-06");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("soma meses respeitando o último dia do mês", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-12-15", 2)).toBe("2027-02-15");
  });

  it("calcula diferença de dias e dia da semana", () => {
    expect(diffDays("2026-12-05", "2027-01-11")).toBe(37);
    expect(weekdayOf("2026-12-05")).toBe(6); // sábado
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30"); // domingo → segunda anterior
    expect(startOfWeek("2026-12-07")).toBe("2026-12-07");
  });

  it("valida datas e horários", () => {
    expect(isValidDate("2027-02-29")).toBe(false);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("05/12/2026")).toBe(false);
    expect(isValidTime("23:59")).toBe(true);
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("7:00")).toBe(false);
  });

  it("monta a grade do mês começando na segunda", () => {
    const grid = monthGrid("2026-12-10");
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe("2026-11-30");
    expect(weekdayOf(grid[0])).toBe(1);
  });
});

describe("horários", () => {
  it("converte entre HH:MM e minutos (com volta no dia)", () => {
    expect(timeToMinutes("16:30")).toBe(990);
    expect(minutesToTime(990)).toBe("16:30");
    expect(minutesToTime(-30)).toBe("23:30");
    expect(minutesToTime(1440 + 15)).toBe("00:15");
  });

  it("mede o sono atravessando a meia-noite", () => {
    expect(sleepDurationMinutes("22:30", "07:00")).toBe(510);
    expect(sleepDurationMinutes("01:00", "09:00")).toBe(480);
  });

  it("formata duração", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(75)).toBe("1 h 15");
  });
});

describe("fusos horários", () => {
  it("lê a data e a hora locais em São Paulo", () => {
    const now = zonedNow("America/Sao_Paulo", new Date("2026-12-06T02:30:00Z"));
    expect(now.date).toBe("2026-12-05");
    expect(now.time).toBe("23:30");
    expect(now.minutes).toBe(23 * 60 + 30);
    expect(now.weekday).toBe(6);
  });

  it("converte horário local em instante UTC", () => {
    expect(zonedToUtc("2026-12-05", "16:00", "America/Sao_Paulo").toISOString()).toBe("2026-12-05T19:00:00.000Z");
    expect(zonedToUtc("2026-07-01", "09:00", "Europe/Lisbon").toISOString()).toBe("2026-07-01T08:00:00.000Z");
  });
});

describe("textos", () => {
  it("rotula dias próximos", () => {
    expect(relativeDayLabel("2026-12-05", "2026-12-05")).toBe("Hoje");
    expect(relativeDayLabel("2026-12-06", "2026-12-05")).toBe("Amanhã");
    expect(relativeDayLabel("2026-12-04", "2026-12-05")).toBe("Ontem");
    expect(relativeDayLabel("2026-12-09", "2026-12-05")).toBe("Quarta-feira");
    expect(relativeDayLabel("2026-12-20", "2026-12-05")).toBe("20/12");
  });

  it("formata data por extenso e saudação", () => {
    expect(formatDateLong("2026-12-05")).toBe("sábado, 5 de dezembro");
    expect(greeting(6)).toBe("Bom dia");
    expect(greeting(13)).toBe("Boa tarde");
    expect(greeting(22)).toBe("Boa noite");
    expect(greeting(3)).toBe("Boa noite");
  });
});
