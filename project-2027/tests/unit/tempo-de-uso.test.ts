import { describe, expect, it } from "vitest";
import { REPORT_EVERY_MIN, screenTime, TICK_MS } from "@/lib/client/screen-time";

/** Tempo de uso das contas de menores: junta os minutos no aparelho e manda de uma vez, sem perder nem inventar. */
function start() {
  let now = 1_000_000;
  const time = screenTime(() => now);
  return { time, pass: (seconds: number) => void (now += seconds * 1000) };
}

describe("tempo com a tela visível", () => {
  it("conta os minutos inteiros e guarda o resto", () => {
    const { time, pass } = start();
    time.show();
    for (let i = 0; i < REPORT_EVERY_MIN; i++) {
      pass(60);
      time.measure();
    }
    expect(time.minutes()).toBe(5);
    pass(30);
    time.hide();
    time.sent(5);
    expect(time.minutes()).toBe(0);
    // Meia hora depois, mais 30 segundos: completa o minuto que ficou pela metade.
    pass(1_800);
    time.show();
    pass(30);
    time.hide();
    expect(time.minutes()).toBe(1);
  });

  it("escondida não conta, e avisar duas vezes que apareceu não recomeça a contagem", () => {
    const { time, pass } = start();
    time.measure();
    pass(600);
    time.hide();
    expect(time.minutes()).toBe(0);
    time.show();
    pass(40);
    time.show();
    pass(20);
    time.measure();
    expect(time.minutes()).toBe(1);
  });

  it("o computador dormiu com a tela aberta: a noite não vira uso", () => {
    const { time, pass } = start();
    time.show();
    pass(8 * 3600);
    time.measure();
    expect(time.minutes()).toBe(1);
  });

  it("relógio do aparelho voltou no tempo: nada é descontado", () => {
    const { time, pass } = start();
    time.show();
    pass(TICK_MS / 1000);
    time.measure();
    pass(-3_600);
    time.measure();
    expect(time.minutes()).toBe(1);
  });
});
