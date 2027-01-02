import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withinTime } from "@/lib/host";
import { forEachLimited } from "@/lib/parallel";

const HOST = Symbol.for("@vercel/request-context");
const host = globalThis as { [HOST]?: { get: () => { waitUntil: (work: Promise<unknown>) => void } } };
let kept: Promise<unknown>[];

beforeEach(() => {
  kept = [];
  host[HOST] = { get: () => ({ waitUntil: (work) => void kept.push(work) }) };
  vi.useFakeTimers();
});
afterEach(() => {
  delete host[HOST];
  vi.useRealTimers();
});

const after = <T>(ms: number, end: () => T) => new Promise<T>((resolve, reject) => setTimeout(() => { try { resolve(end()); } catch (err) { reject(err); } }, ms));

describe("responder antes do fim de um trabalho demorado", () => {
  it("se o trabalho termina a tempo, devolve o resultado e não segura o servidor", async () => {
    const answer = withinTime(after(900, () => ({ sent: 3 })), 1_000);
    await vi.advanceTimersByTimeAsync(900);
    expect(await answer).toEqual({ sent: 3 });
    expect(kept).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("se demora, devolve nulo e mantém o servidor ligado até o fim", async () => {
    let finished = false;
    const answer = withinTime(after(5_000, () => ({ finished: (finished = true) })), 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await answer).toBeNull();
    expect(finished).toBe(false);
    expect(kept).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4_000);
    await kept[0];
    expect(finished).toBe(true);
  });

  it("uma falha a tempo chega a quem chamou; depois da resposta, não derruba o servidor", async () => {
    const fail = () => {
      throw new Error("sem banco");
    };
    const early = expect(withinTime(after<object>(500, fail), 1_000)).rejects.toThrow("sem banco");
    await vi.advanceTimersByTimeAsync(500);
    await early;
    const late = withinTime(after<object>(2_000, fail), 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await late).toBeNull();
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(kept[0]).resolves.toBeUndefined();
  });
});

describe("trabalhos em paralelo com limite", () => {
  it("passa por todos sem nunca ter mais que o limite ao mesmo tempo", async () => {
    let running = 0;
    let most = 0;
    const seen: number[] = [];
    const all = forEachLimited(Array.from({ length: 10 }, (_, i) => i), 3, async (i) => {
      most = Math.max(most, ++running);
      await after(100, () => undefined);
      running--;
      seen.push(i);
    });
    await vi.runAllTimersAsync();
    await all;
    expect(most).toBe(3);
    expect(seen.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
