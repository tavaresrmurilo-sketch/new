/**
 * Relógio do treino ao vivo. Tudo é calculado a partir de horários gravados no servidor (início,
 * pausa e última atividade), nunca de um contador no aparelho: com a tela bloqueada ou o app
 * fechado, o tempo continua certo ao voltar.
 */

export type SessionClock = {
  startedAt: Date;
  /** Início da pausa atual (null quando não está pausado). */
  pausedAt: Date | null;
  /** Segundos já pausados (pausas encerradas). */
  pausedSec: number;
  /** Última série salva, marcada ou alterada (null em sessões antigas). */
  lastActivityAt: Date | null;
};

/** Sem nenhuma atividade por 3 horas, o treino provavelmente foi esquecido aberto. */
export const FORGOTTEN_IDLE_MS = 3 * 3600_000;
/** Pausado há mais de 12 horas também conta como esquecido. */
export const FORGOTTEN_PAUSE_MS = 12 * 3600_000;
/** Duração máxima aceita para um treino (5 horas), como no cálculo automático. */
export const MAX_SESSION_SEC = 5 * 3600;

/** Tempo de treino em segundos, descontando as pausas. */
export function elapsedSec(clock: Pick<SessionClock, "startedAt" | "pausedAt" | "pausedSec">, now: number): number {
  const end = clock.pausedAt ? clock.pausedAt.getTime() : now;
  return Math.max(0, Math.floor((end - clock.startedAt.getTime()) / 1000) - Math.max(0, clock.pausedSec));
}

/** Momento da última atividade conhecida (ou o início, para sessões sem registro). */
export function lastActivity(clock: Pick<SessionClock, "startedAt" | "lastActivityAt">): number {
  return Math.max(clock.startedAt.getTime(), clock.lastActivityAt?.getTime() ?? 0);
}

export type ForgottenReason = "outro_dia" | "parado" | "pausa_longa";

/**
 * Treino esquecido em andamento: começou em outro dia, está parado há mais de 3 horas ou pausado há
 * mais de 12 horas. `today` e `startedOn` são datas locais (AAAA-MM-DD) no fuso da pessoa.
 */
export function forgottenReason(clock: SessionClock, now: number, startedOn: string, today: string): ForgottenReason | null {
  if (clock.pausedAt && now - clock.pausedAt.getTime() > FORGOTTEN_PAUSE_MS) return "pausa_longa";
  if (!clock.pausedAt && now - lastActivity(clock) > FORGOTTEN_IDLE_MS) return "parado";
  if (startedOn < today) return "outro_dia";
  return null;
}

/**
 * Duração sugerida ao finalizar um treino esquecido: do início até a última atividade registrada,
 * menos as pausas; sem atividade, 0 (a pessoa informa). Limitada a 5 horas.
 */
export function suggestedDurationSec(clock: SessionClock): number {
  const active = Math.floor((lastActivity(clock) - clock.startedAt.getTime()) / 1000) - Math.max(0, clock.pausedSec);
  return Math.min(MAX_SESSION_SEC, Math.max(0, active));
}

/**
 * Pausa adicional ao continuar um treino esquecido: o tempo parado (da última atividade até agora)
 * passa a contar como pausa, para o cronômetro mostrar só o tempo treinando.
 */
export function idleGapSec(clock: SessionClock, now: number): number {
  const from = clock.pausedAt ? clock.pausedAt.getTime() : lastActivity(clock);
  return Math.max(0, Math.floor((now - from) / 1000));
}

/** Diferença entre o relógio do servidor e o do aparelho (para corrigir celulares com hora errada). */
export function clockOffset(serverNow: number, deviceNow: number): number {
  const diff = serverNow - deviceNow;
  // Diferenças pequenas são só a latência da página; acima de 5 s, o aparelho está com a hora errada.
  return Math.abs(diff) > 5_000 ? diff : 0;
}

/** "ontem às 18:05", "sexta, 11/12, às 18:05" ou "hoje às 07:30". */
export function startedLabel(startedAt: Date, today: string, timeZone: string): string {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(startedAt);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" }).format(startedAt);
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000);
  if (days <= 0) return `hoje às ${time}`;
  if (days === 1) return `ontem às ${time}`;
  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone, weekday: "long" }).format(startedAt).replace("-feira", "");
  return `${weekday}, ${date.slice(8, 10)}/${date.slice(5, 7)}, às ${time}`;
}

/** Valida a duração informada pela pessoa (em minutos) e devolve segundos, ou null se inválida. */
export function durationFromMinutes(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n < 1 || n > MAX_SESSION_SEC / 60) return null;
  return Math.round(n * 60);
}
