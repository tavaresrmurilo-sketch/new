/**
 * Prontidão do dia calculada de forma transparente a partir do check-in e do sono
 * registrados pela própria pessoa. Não é diagnóstico — é um resumo para orientar o dia.
 */

export type ReadinessInput = {
  energy?: number | null; // 1 (sem energia) – 5 (muita energia)
  soreness?: number | null; // 1 (nenhuma dor muscular) – 5 (muito dolorido)
  mood?: number | null; // 1 (ruim) – 5 (ótimo)
  stress?: number | null; // 1 (tranquilo) – 5 (muito estressado)
  pain?: boolean | null;
  sleepMinutes?: number | null;
  sleepQuality?: number | null; // 1 – 5
  /** Mínimo de horas de sono recomendado para a idade (padrão: adulto, 7 h). */
  sleepMinHours?: number | null;
};

export type ReadinessComponent = { key: string; label: string; weight: number; value: number | null };

export type Readiness = {
  score: number | null;
  level: "alta" | "moderada" | "baixa" | null;
  components: ReadinessComponent[];
  painFlag: boolean;
  recommendations: string[];
};

/** Referência de sono para adolescentes (13–17 anos): 8 a 10 horas. Adultos: 7 a 9 h (ver profile-options). */
export const TEEN_SLEEP_MIN_HOURS = 8;
export const TEEN_SLEEP_MAX_HOURS = 10;
export const ADULT_SLEEP_MIN_HOURS = 7;

function scale(value: number | null | undefined, invert = false): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const v = Math.min(5, Math.max(1, value));
  const n = (v - 1) / 4;
  return invert ? 1 - n : n;
}

export function computeReadiness(input: ReadinessInput): Readiness {
  const minHours = input.sleepMinHours && input.sleepMinHours > 0 ? input.sleepMinHours : ADULT_SLEEP_MIN_HOURS;
  const sleepRatio = input.sleepMinutes && input.sleepMinutes > 0 ? Math.min(1, input.sleepMinutes / (minHours * 60)) : null;
  const components: ReadinessComponent[] = [
    { key: "sleep", label: "Horas de sono", weight: 30, value: sleepRatio },
    { key: "sleepQuality", label: "Qualidade do sono", weight: 15, value: scale(input.sleepQuality) },
    { key: "energy", label: "Energia", weight: 20, value: scale(input.energy) },
    { key: "soreness", label: "Dor muscular", weight: 15, value: scale(input.soreness, true) },
    { key: "mood", label: "Humor", weight: 10, value: scale(input.mood) },
    { key: "stress", label: "Estresse", weight: 10, value: scale(input.stress, true) },
  ];
  const available = components.filter((c) => c.value !== null);
  const totalWeight = available.reduce((a, c) => a + c.weight, 0);
  const painFlag = Boolean(input.pain);

  // Sem check-in nem sono, não há base para calcular.
  if (totalWeight < 30) {
    return { score: null, level: null, components, painFlag, recommendations: [] };
  }

  let score = Math.round((available.reduce((a, c) => a + c.weight * (c.value ?? 0), 0) / totalWeight) * 100);
  if (painFlag) score = Math.min(score, 40);
  const level = score >= 75 ? "alta" : score >= 50 ? "moderada" : "baixa";

  const recommendations: string[] = [];
  if (painFlag) {
    recommendations.push("Você registrou dor. Não treine com dor: descanse e procure um profissional de saúde se continuar.");
  }
  if (input.sleepMinutes && input.sleepMinutes < minHours * 60) {
    recommendations.push(`Dormiu menos de ${minHours} h. Tente deitar mais cedo hoje — o sono faz parte da recuperação.`);
  }
  if ((input.soreness ?? 0) >= 4) {
    recommendations.push("Dor muscular alta: prefira mobilidade e recuperação ativa e não aumente cargas hoje.");
  }
  if ((input.energy ?? 5) <= 2) {
    recommendations.push("Energia baixa: capriche nas refeições e na hidratação, e vá com calma no treino.");
  }
  if ((input.stress ?? 0) >= 4) {
    recommendations.push("Estresse alto: respiração lenta por 5 minutos e uma pausa de telas ajudam.");
  }
  if (recommendations.length === 0) {
    recommendations.push(
      level === "alta"
        ? "Boa prontidão. Siga o treino planejado, com técnica em primeiro lugar."
        : "Prontidão moderada. Mantenha o planejado sem aumentar cargas e observe como o corpo responde.",
    );
  }
  return { score, level, components, painFlag, recommendations };
}

export const READINESS_LABEL: Record<string, string> = { alta: "Alta", moderada: "Moderada", baixa: "Baixa" };
