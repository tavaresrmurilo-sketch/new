import { describe, expect, it } from "vitest";
import { EXERCISE_LIBRARY } from "@/lib/training/exercise-library";
import { assignWeekdays, findTemplateSet, PLAN_TEMPLATES, TEMPLATE_BY_KEY, TEMPLATE_SETS, templateSetFor } from "@/lib/training/templates";

describe("planos prontos por local e nível", () => {
  it("escolhe o conjunto conforme o local e o nível (nível inválido vira iniciante)", () => {
    expect(templateSetFor("academia", "avancado").key).toBe("academia-avancado");
    expect(templateSetFor("casa", "intermediario").key).toBe("casa-intermediario");
    expect(templateSetFor("ar_livre", "iniciante").key).toBe("ar-livre-iniciante");
    expect(templateSetFor("academia", "qualquer").key).toBe("academia-iniciante");
    const misto = templateSetFor("misto", "intermediario");
    expect(misto.key).toBe("misto-intermediario");
    expect(misto.extras[0]).toBe("casa-a");
    expect(findTemplateSet("misto-avancado")?.key).toBe("misto-avancado");
    expect(findTemplateSet("nao-existe")).toBeNull();
  });

  it("todo plano citado existe e todo exercício citado está na biblioteca", () => {
    const slugs = new Set(EXERCISE_LIBRARY.map((e) => e.slug));
    for (const set of TEMPLATE_SETS) for (const key of [...set.rotation, ...set.extras]) expect(TEMPLATE_BY_KEY.has(key), key).toBe(true);
    for (const plan of PLAN_TEMPLATES) for (const item of plan.items) expect(slugs.has(item.slug), `${plan.key}: ${item.slug}`).toBe(true);
  });

  it("treinos de casa e ao ar livre não pedem equipamento de academia", () => {
    const bySlug = new Map(EXERCISE_LIBRARY.map((e) => [e.slug, e]));
    for (const set of TEMPLATE_SETS.filter((s) => !s.key.startsWith("academia"))) {
      for (const key of set.rotation) {
        for (const item of TEMPLATE_BY_KEY.get(key)!.items) {
          expect(bySlug.get(item.slug)!.equipment ?? "", `${key}: ${item.slug}`).not.toMatch(/máquina|polia|leg press|peck deck|rack/i);
        }
      }
    }
  });

  it("distribui a rotação nos dias de treino (seg → dom) e deixa extras sem dia", () => {
    const set = templateSetFor("academia", "iniciante");
    expect(assignWeekdays(set, [5, 1, 3])).toEqual([
      { key: "acad-fb-a", weekdays: [1, 5] },
      { key: "acad-fb-b", weekdays: [3] },
      { key: "cardio-leve", weekdays: [] },
      { key: "alongamento", weekdays: [] },
    ]);
    // Domingo vem por último na semana.
    expect(assignWeekdays(templateSetFor("academia", "avancado"), [0, 2, 4]).slice(0, 3)).toEqual([
      { key: "acad-push", weekdays: [2] },
      { key: "acad-pull", weekdays: [4] },
      { key: "acad-legs", weekdays: [0] },
    ]);
    // Sem dias de treino: planos ficam sem dia fixo.
    expect(assignWeekdays(set, []).every((p) => p.weekdays.length === 0)).toBe(true);
  });
});
