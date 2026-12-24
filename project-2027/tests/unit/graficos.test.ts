import { describe, expect, it } from "vitest";
import { formatValue, withUnit } from "@/components/charts/formats";
import { axisOf, depthOf, labelsThatFit, positionsOf, slotsOf, smoothPath } from "@/components/charts/scale";

describe("eixo dos gráficos", () => {
  it("barras: começa em zero e termina numa marca redonda que cobre o maior valor", () => {
    expect(axisOf([0, 3, 4], { from: 0, integer: true })).toEqual({ min: 0, max: 4, ticks: [0, 1, 2, 3, 4] });
    expect(axisOf([2500, 3890], { from: 0, integer: true })).toEqual({ min: 0, max: 4000, ticks: [0, 1000, 2000, 3000, 4000] });
    expect(axisOf([130], { from: 0, integer: true })).toEqual({ min: 0, max: 150, ticks: [0, 50, 100, 150] });
  });

  it("contagens nunca têm marca quebrada, nem sem dados", () => {
    expect(axisOf([1], { from: 0, integer: true }).ticks).toEqual([0, 1]);
    expect(axisOf([0, 0], { from: 0, integer: true }).ticks).toEqual([0, 1]);
    expect(axisOf([], { from: 0, integer: true }).ticks.every(Number.isInteger)).toBe(true);
  });

  it("linhas: abre perto dos valores e aceita pontas fixas", () => {
    expect(axisOf([42.5, 47.5])).toEqual({ min: 42, max: 48, ticks: [42, 44, 46, 48] });
    expect(axisOf([10, 90], { from: 0, to: 100, integer: true }).ticks).toEqual([0, 25, 50, 75, 100]);
    expect(axisOf([7], { from: 0, to: 12, integer: true }).ticks).toEqual([0, 5, 10]);
  });

  it("um valor só fica no meio, com folga (não vira linha no teto)", () => {
    const a = axisOf([40]);
    expect(a.min).toBeLessThan(40);
    expect(a.max).toBeGreaterThan(40);
    expect(depthOf(a, 40)).toBeGreaterThan(0.2);
    expect(depthOf(a, 40)).toBeLessThan(0.8);
  });

  it("todas as marcas cobrem todos os valores, em qualquer escala", () => {
    for (const values of [[0.4, 0.9], [3, 1000], [12.25, 12.5, 13], [98, 104.5], [7, 7, 7], [0, 12000]]) {
      const a = axisOf(values);
      expect(a.min).toBeLessThanOrEqual(Math.min(...values));
      expect(a.max).toBeGreaterThanOrEqual(Math.max(...values));
      expect(a.ticks[0]).toBe(a.min);
      expect(a.ticks.at(-1)).toBeCloseTo(a.max, 6);
      expect(a.ticks.length).toBeLessThanOrEqual(7);
    }
  });
});

describe("posição dos pontos", () => {
  it("datas ficam na proporção dos dias", () => {
    expect(positionsOf(["2026-12-01", "2026-12-03", "2026-12-11"])).toEqual([0, 0.2, 1]);
  });

  it("rótulos que não são datas (ou dias repetidos) ficam em distâncias iguais", () => {
    expect(positionsOf(["seg", "ter", "qua"])).toEqual([0, 0.5, 1]);
    expect(positionsOf(["2026-12-01", "2026-12-01", "2026-12-11"])).toEqual([0, 0.5, 1]);
    expect(positionsOf(["2026-12-01"])).toEqual([0.5]);
    expect(slotsOf(4)).toEqual([0.125, 0.375, 0.625, 0.875]);
  });
});

describe("rótulos do eixo", () => {
  const span = (i: number, positions: number[], labels: string[], width: number) => {
    const own = labels[i]!.length * 6;
    const start = Math.min(width - own, Math.max(0, positions[i]! * width - own / 2));
    return [start, start + own] as const;
  };

  it("nunca se encostam, nem no celular estreito nem no gráfico largo, e o mais recente aparece", () => {
    const daily = Array.from({ length: 30 }, (_, i) => `${String((i % 30) + 1).padStart(2, "0")} nov`);
    const uneven = [0, 0.01, 0.02, 0.4, 0.41, 0.9, 1];
    for (const [positions, labels] of [
      [slotsOf(30), daily],
      [slotsOf(12), daily.slice(0, 12)],
      [uneven, daily.slice(0, 7)],
    ] as const) {
      const room = labelsThatFit([...positions], [...labels]);
      expect(room.at(-1)).toBe("sempre");
      for (const [width, shown] of [[200, ["sempre"]], [390, ["sempre", "largo"]]] as const) {
        const spans = labels.map((_, i) => i).filter((i) => (shown as readonly string[]).includes(room[i]!)).map((i) => span(i, [...positions], [...labels], width));
        for (let i = 1; i < spans.length; i++) expect(spans[i]![0] - spans[i - 1]![1]).toBeGreaterThanOrEqual(9.99);
      }
    }
  });

  it("poucos rótulos curtos aparecem todos", () => {
    expect(labelsThatFit(slotsOf(7), ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"], { narrow: 230 })).toEqual(Array(7).fill("sempre"));
    // Com "Hoje" no fim, o dia de ontem continua aparecendo num celular comum.
    expect(labelsThatFit(slotsOf(7), ["Sex", "Sáb", "Dom", "Seg", "Ter", "Qua", "Hoje"], { narrow: 220 })).toEqual(Array(7).fill("sempre"));
  });
});

describe("curva", () => {
  /** Pontos da curva de Bézier de cada trecho, para conferir que ela não inventa picos. */
  function sampled(path: string): number[] {
    const nums = path.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    let [, y0] = [nums[0]!, nums[1]!];
    const ys: number[] = [y0];
    for (let i = 2; i < nums.length; i += 6) {
      const [y1, y2, y3] = [nums[i + 1]!, nums[i + 3]!, nums[i + 5]!];
      for (let t = 0.1; t <= 1; t += 0.1) ys.push((1 - t) ** 3 * y0 + 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3 * y3);
      y0 = y3;
    }
    return ys;
  }

  it("passa pelos pontos e não ultrapassa os valores registrados", () => {
    const ys = [100, 40, 42, 42, 10, 90];
    const path = smoothPath(ys.map((y, i) => ({ x: i * 20, y })));
    expect(path.startsWith("M0 100")).toBe(true);
    expect(path.endsWith("100 90")).toBe(true);
    const drawn = sampled(path);
    expect(Math.min(...drawn)).toBeGreaterThanOrEqual(9.9);
    expect(Math.max(...drawn)).toBeLessThanOrEqual(100.1);
  });

  it("nenhum, um e dois pontos", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([{ x: 5, y: 7 }])).toBe("M5 7");
    expect(smoothPath([{ x: 0, y: 0 }, { x: 30, y: 60 }])).toBe("M0 0C10 20 20 40 30 60");
  });
});

describe("valores com unidade", () => {
  it("singular e plural, sem espaço duplo", () => {
    expect(withUnit(1, "int", ["treino", "treinos"])).toBe("1 treino");
    expect(withUnit(3, "int", ["treino", "treinos"])).toBe("3 treinos");
    expect(withUnit(2.5, "decimal", " L")).toBe("2,5 L");
    expect(withUnit(47.5, "kg", "kg")).toBe("47,5 kg");
    expect(withUnit(80, "percent")).toBe("80%");
    expect(formatValue(7.5, "hours")).toBe("7h30");
  });
});
