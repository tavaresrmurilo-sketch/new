import { describe, expect, it } from "vitest";
import { monthPeriod, periodFrom, pdfSafe, quarterPeriod, reportHighlights, reportShareText, reportSuggestions, weekPeriod, yearPeriod, type SuggestionInput } from "@/lib/reports";

const base: SuggestionInput = {
  kind: "semana",
  sessionsDone: 3,
  sessionsPlanned: 3,
  sessionsDue: 3,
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
    expect(monthPeriod("2026-11", "2026-12-16")).toMatchObject({ kind: "mes", start: "2026-11-01", end: "2026-11-30", complete: true, elapsedDays: 30, totalDays: 30, prevStart: "2026-10-01", prevCutoff: "2026-10-31" });
    const now = monthPeriod(null, "2026-12-16");
    expect(now).toMatchObject({ start: "2026-12-01", cutoff: "2026-12-16", complete: false, elapsedDays: 16, label: "Dezembro de 2026" });
    expect(monthPeriod("2027-01", "2026-12-16").start).toBe("2026-12-01");
    // 31 de março compara com fevereiro inteiro (sem passar do último dia).
    expect(monthPeriod("2026-03", "2026-04-02").prevCutoff).toBe("2026-02-28");
    expect(monthPeriod("2026-03", "2026-03-31").prevCutoff).toBe("2026-02-28");
  });

  it("3 meses: 13 semanas inteiras que terminam na semana do dia, e as 13 de antes", () => {
    const p = quarterPeriod(null, "2026-12-24"); // quinta
    expect(p).toMatchObject({ kind: "trimestre", start: "2026-09-28", end: "2026-12-27", cutoff: "2026-12-24", complete: false, elapsedDays: 88, totalDays: 91, bucket: "semana" });
    expect(p).toMatchObject({ prevStart: "2026-06-29", prevEnd: "2026-09-27", prevCutoff: "2026-09-24", query: "periodo=trimestre&fim=2026-12-27", nextQuery: null });
    const before = periodFrom(Object.fromEntries(new URLSearchParams(p.previousQuery)), "2026-12-24");
    expect(before).toMatchObject({ kind: "trimestre", start: "2026-06-29", end: "2026-09-27", complete: true, nextQuery: "periodo=trimestre&fim=2026-12-27" });
    // Avançar de um período antigo nunca passa da semana atual.
    expect(periodFrom(Object.fromEntries(new URLSearchParams(quarterPeriod("2026-10-20", "2026-12-24").nextQuery!)), "2026-12-24").end).toBe("2026-12-27");
  });

  it("ano: 12 meses que terminam no mês atual, comparados aos 12 de antes", () => {
    const p = yearPeriod(null, "2026-12-24");
    expect(p).toMatchObject({ kind: "ano", start: "2026-01-01", end: "2026-12-31", prevStart: "2025-01-01", prevEnd: "2025-12-31", prevCutoff: "2025-12-24", bucket: "mes", label: "jan/2026 a dez/2026" });
    expect(yearPeriod("2026-03", "2026-12-24")).toMatchObject({ start: "2025-04-01", end: "2026-03-31", complete: true, prevStart: "2024-04-01", prevCutoff: "2025-03-31" });
  });

  it("endereço inválido, futuro ou de outro período: o período atual do tipo pedido (ou a semana)", () => {
    const today = "2026-12-24";
    expect(periodFrom({}, today)).toMatchObject({ kind: "semana", start: "2026-12-21" });
    expect(periodFrom({ periodo: "decada" }, today).kind).toBe("semana");
    expect(periodFrom({ periodo: "mes", mes: "2099-01" }, today).start).toBe("2026-12-01");
    expect(periodFrom({ periodo: "mes", mes: "2026-13" }, today).start).toBe("2026-12-01");
    expect(periodFrom({ periodo: "trimestre", fim: "2099-01-01" }, today).end).toBe("2026-12-27");
    expect(periodFrom({ periodo: "ano", mes: "'; drop table" }, today).end).toBe("2026-12-31");
  });
});

describe("sugestões e destaques", () => {
  it("período equilibrado: uma sugestão positiva, sem cobrança", () => {
    const s = reportSuggestions(base);
    expect(s).toHaveLength(1);
    expect(s[0]!.text).toMatch(/Constância em dia/);
  });

  it("aponta o que dá para ajustar, com o caminho no app (no máximo 4)", () => {
    const s = reportSuggestions({ ...base, sessionsDone: 1, sessionsDue: 3, nightsInRange: 1, hydrationDaysOnGoal: 1, habitsDone: 2, painDays: 3 });
    expect(s).toHaveLength(4);
    expect(s[0]!.text).toMatch(/dor em 3 dias/);
    expect(s.map((x) => x.href)).toEqual(["/recuperacao", "/treino/fichas", "/ajustes#notif-sono", "/nutricao/agua"]);
    for (const x of s) expect(x.text).not.toMatch(/dieta|peso|caloria/i);
  });

  it("no começo do período, ninguém está atrasado: só contam os treinos que já deviam ter acontecido", () => {
    // Terça-feira, um treino feito de 5 na semana, e só 1 previsto até aqui.
    const onTrack = reportSuggestions({ ...base, sessionsDone: 1, sessionsPlanned: 5, sessionsDue: 1 });
    expect(onTrack.some((x) => x.href === "/treino/fichas")).toBe(false);
    expect(onTrack[0]!.text).toMatch(/Constância em dia/);
    const late = reportSuggestions({ ...base, sessionsDone: 1, sessionsPlanned: 5, sessionsDue: 4 });
    expect(late[0]!.text).toMatch(/^Foram 1 de 4 treinos planejados até aqui\./);
  });

  it("em períodos longos, dor em um dia ou outro não vira alerta", () => {
    expect(reportSuggestions({ ...base, kind: "trimestre", painDays: 3 }).some((x) => x.href === "/recuperacao")).toBe(false);
    expect(reportSuggestions({ ...base, kind: "trimestre", painDays: 6 })[0]!.text).toMatch(/dor em 6 dias em 3 meses/);
    expect(reportSuggestions({ ...base, kind: "ano" })[0]!.text).toMatch(/^Constância em dia em 12 meses/);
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
