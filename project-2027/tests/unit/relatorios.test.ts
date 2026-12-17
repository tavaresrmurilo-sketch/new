import { describe, expect, it } from "vitest";
import { monthPeriod, pdfSafe, reportHighlights, reportShareText, reportSuggestions, weekPeriod, type SuggestionInput } from "@/lib/reports";

const base: SuggestionInput = {
  kind: "semana",
  sessionsDone: 3,
  sessionsPlanned: 3,
  nightsLogged: 5,
  nightsInRange: 4,
  hydrationDaysLogged: 5,
  hydrationDaysOnGoal: 4,
  habitsDone: 8,
  habitsTarget: 10,
  painDays: 0,
  checkins: 4,
  mobilityMinutes: 20,
};

describe("períodos dos relatórios", () => {
  it("semana em andamento compara com os mesmos dias da anterior", () => {
    const p = weekPeriod("2026-12-16", "2026-12-16"); // quarta
    expect(p).toMatchObject({ kind: "semana", start: "2026-12-14", end: "2026-12-20", cutoff: "2026-12-16", complete: false, elapsedDays: 3, prevStart: "2026-12-07", prevCutoff: "2026-12-09" });
    expect(p.query).toBe("periodo=semana&semana=2026-12-14");
    // Semana futura ou inválida: volta para a atual.
    expect(weekPeriod("2027-01-10", "2026-12-16").start).toBe("2026-12-14");
    expect(weekPeriod("abc", "2026-12-16").start).toBe("2026-12-14");
    expect(weekPeriod("2026-12-01", "2026-12-16")).toMatchObject({ start: "2026-11-30", complete: true, elapsedDays: 7 });
  });

  it("mês: completo, em andamento e o anterior com no máximo os dias que ele tem", () => {
    expect(monthPeriod("2026-11", "2026-12-16")).toMatchObject({ kind: "mes", start: "2026-11-01", end: "2026-11-30", complete: true, elapsedDays: 30, totalDays: 30, prevStart: "2026-10-01", prevCutoff: "2026-10-30" });
    const now = monthPeriod(null, "2026-12-16");
    expect(now).toMatchObject({ start: "2026-12-01", cutoff: "2026-12-16", complete: false, elapsedDays: 16, label: "Dezembro de 2026" });
    expect(monthPeriod("2027-01", "2026-12-16").start).toBe("2026-12-01");
    // 31 de março compara com fevereiro inteiro (sem passar do último dia).
    expect(monthPeriod("2026-03", "2026-04-02").prevCutoff).toBe("2026-02-28");
  });
});

describe("sugestões e destaques", () => {
  it("período equilibrado: uma sugestão positiva, sem cobrança", () => {
    const s = reportSuggestions(base);
    expect(s).toHaveLength(1);
    expect(s[0]!.text).toMatch(/Constância em dia/);
  });

  it("aponta o que dá para ajustar, com o caminho no app (no máximo 4)", () => {
    const s = reportSuggestions({ ...base, sessionsDone: 1, nightsInRange: 1, hydrationDaysOnGoal: 1, habitsDone: 2, painDays: 3 });
    expect(s).toHaveLength(4);
    expect(s[0]!.text).toMatch(/dor em 3 dias/);
    expect(s.map((x) => x.href)).toEqual(["/recuperacao", "/treino/fichas", "/ajustes#notif-sono", "/nutricao/agua"]);
    for (const x of s) expect(x.text).not.toMatch(/dieta|peso|caloria/i);
  });

  it("destaques iguais aos da tela", () => {
    const h = reportHighlights({ ...base, volumeKg: 1200, sleepAvgMin: 7 * 60 + 30 }, 2500, { min: 7, max: 9 });
    expect(h[0]!.text).toBe("Treinos: 3 de 3 treinos planejados, 1.200 kg de volume.");
    expect(h.some((x) => x.text.startsWith("Sono: média de 7 h 30"))).toBe(true);
  });

  it("compartilhar: só treinos, recordes e dias ativos (nada de sono, dor ou água)", () => {
    const t = reportShareText({ kind: "semana", label: "14/12 a 20/12", sessionsDone: 4, records: 2, activeDays: 6 });
    expect(t).toBe("Minha semana (14/12 a 20/12) no PROJECT 2027: 4 treinos concluídos, 2 recordes pessoais, 6 dias ativos. Sua melhor versão começa hoje.");
    expect(reportShareText({ kind: "mes", label: "Dezembro de 2026", sessionsDone: 1, records: 0, activeDays: 0 })).toMatch(/^Meu mês \(dezembro de 2026\) no PROJECT 2027: 1 treino concluído\./);
  });

  it("texto do PDF só com caracteres das fontes padrão", () => {
    expect(pdfSafe("Ficha → 12/10/8 · 22,5 kg ≥ “ok” ★ 😀 ção")).toBe("Ficha -> 12/10/8 · 22,5 kg >= “ok” *  ção");
  });
});
