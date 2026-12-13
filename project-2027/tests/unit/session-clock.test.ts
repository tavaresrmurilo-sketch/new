import { describe, expect, it } from "vitest";
import { sessionDurationSec } from "@/lib/training/progress";
import {
  clockOffset,
  durationFromMinutes,
  elapsedSec,
  forgottenReason,
  idleGapSec,
  lastActivity,
  MAX_SESSION_SEC,
  startedLabel,
  suggestedDurationSec,
  type SessionClock,
} from "@/lib/training/session-clock";

const T0 = Date.parse("2026-12-12T21:05:00Z"); // 18:05 em São Paulo
const min = 60_000;
const clock = (over: Partial<SessionClock> = {}): SessionClock => ({ startedAt: new Date(T0), pausedAt: null, pausedSec: 0, lastActivityAt: null, ...over });

describe("cronômetro do treino (regressão: duração de mais de 20 horas)", () => {
  it("conta do início até agora, descontando pausas encerradas", () => {
    expect(elapsedSec(clock(), T0 + 45 * min)).toBe(45 * 60);
    expect(elapsedSec(clock({ pausedSec: 10 * 60 }), T0 + 45 * min)).toBe(35 * 60);
  });

  it("pausado, o tempo para de correr (mesmo horas depois)", () => {
    const paused = clock({ pausedAt: new Date(T0 + 30 * min), pausedSec: 5 * 60 });
    expect(elapsedSec(paused, T0 + 31 * min)).toBe(25 * 60);
    expect(elapsedSec(paused, T0 + 20 * 3600_000)).toBe(25 * 60);
  });

  it("treino aberto ontem e esquecido é detectado (não mostra 20 h correndo)", () => {
    const forgotten = clock({ lastActivityAt: new Date(T0 + 50 * min) });
    const nextDay = T0 + 20 * 3600_000;
    expect(forgottenReason(forgotten, nextDay, "2026-12-12", "2026-12-13")).toBe("parado");
    // Mesmo sem passar 3 h parado, começar em outro dia já indica esquecimento.
    expect(forgottenReason(clock({ lastActivityAt: new Date(T0 + 170 * min) }), T0 + 175 * min, "2026-12-12", "2026-12-13")).toBe("outro_dia");
    expect(forgottenReason(forgotten, T0 + 60 * min, "2026-12-12", "2026-12-12")).toBeNull();
  });

  it("pausa longa (mais de 12 h) também conta como esquecido; pausa curta não", () => {
    const paused = clock({ pausedAt: new Date(T0 + 30 * min), lastActivityAt: new Date(T0 + 30 * min) });
    expect(forgottenReason(paused, T0 + 13 * 3600_000, "2026-12-12", "2026-12-12")).toBe("pausa_longa");
    expect(forgottenReason(paused, T0 + 5 * 3600_000, "2026-12-12", "2026-12-12")).toBeNull();
  });

  it("duração sugerida vai do início à última atividade, sem pausas, limitada a 5 h", () => {
    expect(suggestedDurationSec(clock({ lastActivityAt: new Date(T0 + 52 * min), pausedSec: 4 * 60 }))).toBe(48 * 60);
    expect(suggestedDurationSec(clock())).toBe(0);
    expect(suggestedDurationSec(clock({ lastActivityAt: new Date(T0 + 9 * 3600_000) }))).toBe(MAX_SESSION_SEC);
    expect(lastActivity(clock({ lastActivityAt: new Date(T0 - min) }))).toBe(T0);
  });

  it("continuar um treino esquecido transforma o tempo parado em pausa", () => {
    const c = clock({ lastActivityAt: new Date(T0 + 40 * min) });
    const now = T0 + 20 * 3600_000;
    const gap = idleGapSec(c, now);
    expect(elapsedSec({ ...c, pausedSec: gap }, now)).toBe(40 * 60);
    // Se estava pausado, o intervalo conta a partir da pausa.
    expect(idleGapSec(clock({ pausedAt: new Date(T0 + 10 * min) }), T0 + 20 * min)).toBe(10 * 60);
  });

  it("celular com a hora errada: o relógio do servidor corrige o cronômetro", () => {
    expect(clockOffset(T0, T0 - 2_000)).toBe(0); // latência normal
    expect(clockOffset(T0, T0 - 7 * min)).toBe(7 * min);
    expect(clockOffset(T0, T0 + 3 * 3600_000)).toBe(-3 * 3600_000);
  });

  it("duração corrigida pela pessoa: entre 1 e 300 minutos", () => {
    expect(durationFromMinutes("45")).toBe(45 * 60);
    expect(durationFromMinutes("52,5")).toBe(3150);
    expect(durationFromMinutes(0)).toBeNull();
    expect(durationFromMinutes("301")).toBeNull();
    expect(durationFromMinutes("abc")).toBeNull();
  });

  it("rótulo de início mostra o dia quando não é hoje", () => {
    const at = new Date(T0);
    expect(startedLabel(at, "2026-12-12", "America/Sao_Paulo")).toBe("hoje às 18:05");
    expect(startedLabel(at, "2026-12-13", "America/Sao_Paulo")).toBe("ontem às 18:05");
    expect(startedLabel(at, "2026-12-15", "America/Sao_Paulo")).toBe("sábado, 12/12, às 18:05");
  });

  it("duração automática ao concluir para na última série (treino finalizado no dia seguinte não vira 20 h)", () => {
    const sets = [new Date(T0 + 5 * min), new Date(T0 + 48 * min)];
    expect(sessionDurationSec(new Date(T0), sets, new Date(T0 + 20 * 3600_000))).toBe(48 * 60);
  });
});
