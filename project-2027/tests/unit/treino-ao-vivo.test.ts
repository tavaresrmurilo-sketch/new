import { describe, expect, it } from "vitest";
import { compareWithLast, kgText, loadFollowers, loadStep, nextUp, repeatOffer, setsText, stepLoad, stepReps, stepSeconds, type DoneSet } from "@/lib/training/live";

const s = (loadKg: number | null, reps: number | null): DoneSet => ({ loadKg, reps, durationSec: null });
const t = (durationSec: number | null): DoneSet => ({ loadKg: null, reps: null, durationSec });

describe("texto do que foi feito", () => {
  it("junta as séries com a mesma carga", () => {
    expect(setsText([s(57.5, 9), s(57.5, 8), s(57.5, 7)], false)).toBe("57,5 kg × 9, 8, 7");
    expect(setsText([s(40, 10), s(45, 8), s(45, 8)], false)).toBe("40 kg × 10; 45 kg × 8, 8");
    expect(setsText([s(null, 12), s(0, 10)], false)).toBe("12, 10 repetições");
    expect(setsText([s(null, 1)], false)).toBe("1 repetição");
  });

  it("mostra só o que foi registrado, sem inventar números", () => {
    expect(setsText([s(20, null), s(20, null)], false)).toBe("20 kg");
    expect(setsText([s(20, 8), s(20, null)], false)).toBe("20 kg × 8, —");
    expect(setsText([s(null, null)], false)).toBe("");
    expect(setsText([], false)).toBe("");
  });

  it("tempo: junta quando todas são iguais", () => {
    expect(setsText([t(40), t(40), t(40)], true)).toBe("3 × 40 s");
    expect(setsText([t(40), t(35)], true)).toBe("40 s, 35 s");
    expect(setsText([t(1500)], true)).toBe("25 min");
    expect(setsText([t(null)], true)).toBe("");
  });

  it("mantém as duas casas das anilhas pequenas", () => {
    expect(kgText(1.25)).toBe("1,25 kg");
    expect(kgText(1000)).toBe("1.000 kg");
  });
});

describe("série da vez", () => {
  const exercises = ["A", "B", "C"].map((key) => ({ key, sets: [1, 2].map((n) => ({ id: `${key}${n}` })) }));
  const next = (done: string[], current: string | null) => nextUp(exercises, (id) => done.includes(id), current)?.set.id ?? null;

  it("começa pelo primeiro e segue no mesmo exercício", () => {
    expect(next([], null)).toBe("A1");
    expect(next(["A1"], "A")).toBe("A2");
  });

  it("quem pulou um exercício continua no que está fazendo, e não volta para o que pulou", () => {
    expect(next(["A1", "A2", "C1"], "C")).toBe("C2");
  });

  it("no fim, volta ao que ficou para trás", () => {
    expect(next(["A1", "A2", "C1", "C2"], "C")).toBe("B1");
    expect(next(["A1", "A2", "B1", "B2", "C1", "C2"], "C")).toBeNull();
  });

  it("exercício que não está mais no treino: recomeça do primeiro que falta", () => {
    expect(next(["A1"], "trocado")).toBe("A2");
  });
});

describe("carga que acompanha a digitada", () => {
  const ids = ["1", "2", "3", "4"];
  const followers = (loads: string[], edited: string, done: string[] = []) => loadFollowers(ids, edited, (id) => loads[ids.indexOf(id)]!, (id) => done.includes(id));

  it("as séries seguintes por fazer com a mesma carga acompanham", () => {
    expect(followers(["40", "40", "40", "40"], "1")).toEqual(["2", "3", "4"]);
    expect(followers(["40", "40", "40", "40"], "2")).toEqual(["3", "4"]);
    expect(followers(["", "", "", ""], "1")).toEqual(["2", "3", "4"]);
  });

  it("série feita fica como está; as de depois ainda acompanham", () => {
    expect(followers(["40", "40", "40", "40"], "1", ["2"])).toEqual(["3", "4"]);
  });

  it("pirâmide não muda sozinha", () => {
    expect(followers(["40", "45", "50", "55"], "1")).toEqual([]);
    expect(followers(["40", "40", "50", "40"], "1")).toEqual(["2"]);
  });
});

describe("botões − e +", () => {
  it("1 kg até 20 kg; depois, 2,5 kg; e volta pelo mesmo caminho", () => {
    expect([stepLoad(8, 1), stepLoad(19, 1), stepLoad(20, 1), stepLoad(57.5, 1)]).toEqual([9, 20, 22.5, 60]);
    expect([stepLoad(60, -1), stepLoad(22.5, -1), stepLoad(20, -1), stepLoad(9, -1)]).toEqual([57.5, 20, 19, 8]);
    expect(loadStep(20, 1)).toBe(2.5);
    expect(loadStep(20, -1)).toBe(1);
  });

  it("fica entre 0 e o limite do servidor", () => {
    expect(stepLoad(null, 1)).toBe(1);
    expect(stepLoad(null, -1)).toBe(0);
    expect(stepLoad(0.5, -1)).toBe(0);
    expect(stepLoad(499, 1)).toBe(500);
  });
});

describe("repetições e tempo nos botões", () => {
  it("de 1 em 1, de 5 s em 5 s ou de minuto em minuto, sem passar dos limites", () => {
    expect([stepReps(8, 1), stepReps(8, -1), stepReps(null, 1), stepReps(0, -1), stepReps(500, 1)]).toEqual([9, 7, 1, 0, 500]);
    expect([stepSeconds(40, "s", 1), stepSeconds(5, "s", -1), stepSeconds(null, "s", 1), stepSeconds(1200, "min", -1), stepSeconds(36_000, "min", 1)]).toEqual([45, 5, 5, 1140, 36_000]);
  });
});

describe("atalho para a carga da última vez", () => {
  it("aparece quando é diferente da que está na tela", () => {
    expect(repeatOffer(57.5, 40, false)).toBe(57.5);
    expect(repeatOffer(30, 40, false)).toBe(30);
    expect(repeatOffer(40, 40, false)).toBeNull();
    expect(repeatOffer(null, 40, false)).toBeNull();
    expect(repeatOffer(0, null, false)).toBeNull();
  });

  it("menor de 18 anos: nunca oferece uma carga maior que a da tela", () => {
    expect(repeatOffer(57.5, 40, true)).toBeNull();
    expect(repeatOffer(20, null, true)).toBeNull();
    expect(repeatOffer(30, 40, true)).toBe(30);
  });
});

describe("comparação com a última vez", () => {
  it("primeiro a carga", () => {
    expect(compareWithLast([s(60, 6)], [s(57.5, 9)], false)).toEqual({ kind: "mais", text: "+2,5 kg" });
    expect(compareWithLast([s(50, 12)], [s(57.5, 9)], false)).toEqual({ kind: "menos", text: "−7,5 kg" });
  });

  it("mesma carga: séries e, depois, repetições", () => {
    expect(compareWithLast([s(40, 8), s(40, 8)], [s(40, 8)], false)).toEqual({ kind: "mais", text: "+1 série" });
    expect(compareWithLast([s(40, 8), s(40, 9)], [s(40, 8), s(40, 8)], false)).toEqual({ kind: "mais", text: "+1 repetição" });
    expect(compareWithLast([s(40, 8), s(40, 5)], [s(40, 8), s(40, 8)], false)).toEqual({ kind: "menos", text: "−3 repetições" });
    expect(compareWithLast([s(40, 8)], [s(40, 8)], false)).toEqual({ kind: "igual", text: "igual" });
  });

  it("peso do corpo compara repetições; tempo compara a melhor série e o total", () => {
    expect(compareWithLast([s(null, 12), s(null, 12)], [s(null, 10), s(null, 10)], false)).toEqual({ kind: "mais", text: "+4 repetições" });
    expect(compareWithLast([t(50)], [t(40)], true)).toEqual({ kind: "mais", text: "+10 s" });
    expect(compareWithLast([t(40), t(40)], [t(40), t(30)], true)).toEqual({ kind: "mais", text: "+10 s no total" });
  });

  it("sem registro anterior ou sem série feita, não compara", () => {
    expect(compareWithLast([s(40, 8)], [], false)).toBeNull();
    expect(compareWithLast([], [s(40, 8)], false)).toBeNull();
  });
});
