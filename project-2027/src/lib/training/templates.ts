/**
 * Planos de treino prontos para o público geral, por nível (iniciante, intermediário, avançado)
 * e local (academia, casa, ao ar livre), com opções de aeróbico e de alongamento. São pontos de
 * partida conservadores: as cargas começam vazias de propósito e cada pessoa ajusta ao seu ritmo,
 * de preferência com orientação profissional.
 */
import type { ExperienceLevel, TrainingPlace } from "@/lib/profile-options";

export type TemplateItem = {
  slug: string;
  sets: number;
  reps: string;
  restSeconds: number;
  notes?: string;
};

export type PlanKind = "forca" | "aerobico" | "alongamento" | "circuito";

export type PlanTemplate = {
  key: string;
  name: string;
  focus: string;
  color: string;
  notes: string;
  kind: PlanKind;
  items: TemplateItem[];
};

const STRENGTH_NOTES =
  "Aqueça por 5 a 10 minutos (caminhada, bicicleta ou polichinelo leve) antes de começar. Use cargas que permitam terminar " +
  "todas as séries com boa técnica. Aumente a carga aos poucos, só depois de completar as repetições com facilidade em duas " +
  "sessões seguidas. Pare se sentir dor.";

const HOME_NOTES =
  "Escolha um espaço livre e um piso que não escorregue. Faça os movimentos devagar e com controle. Fique bem hidratado " +
  "e pare se sentir dor, tontura ou falta de ar fora do normal.";

const CARDIO_NOTES =
  "Ritmo em que dá para conversar, mas não cantar. Aumente o tempo aos poucos (até 10% por semana). Hidrate-se e prefira " +
  "horários mais frescos ao ar livre.";

const STRETCH_NOTES =
  "Movimentos suaves, sem balanço e sem dor. Respire devagar e mantenha cada posição pelo tempo indicado. Ótimo depois do " +
  "treino ou antes de dormir.";

export const PLAN_TEMPLATES: PlanTemplate[] = [
  /* ---------------------------------------------------------------- Academia */
  {
    key: "acad-fb-a",
    name: "Corpo inteiro A",
    focus: "Base de força para pernas, costas, peito e abdômen",
    color: "blue",
    kind: "forca",
    notes: STRENGTH_NOTES,
    items: [
      { slug: "leg-press", sets: 3, reps: "10-12", restSeconds: 90, notes: "Comece leve e aprenda o movimento." },
      { slug: "puxada-frontal", sets: 3, reps: "10-12", restSeconds: 75 },
      { slug: "supino-halteres", sets: 3, reps: "10-12", restSeconds: 75 },
      { slug: "mesa-flexora", sets: 2, reps: "12", restSeconds: 60 },
      { slug: "elevacao-lateral", sets: 2, reps: "12", restSeconds: 60 },
      { slug: "prancha-frontal", sets: 3, reps: "20-30s", restSeconds: 45 },
    ],
  },
  {
    key: "acad-fb-b",
    name: "Corpo inteiro B",
    focus: "Glúteos, costas, ombros e estabilidade",
    color: "cyan",
    kind: "forca",
    notes: STRENGTH_NOTES,
    items: [
      { slug: "agachamento-goblet", sets: 3, reps: "10", restSeconds: 90, notes: "Técnica antes de carga." },
      { slug: "remada-baixa", sets: 3, reps: "10-12", restSeconds: 75 },
      { slug: "desenvolvimento-halteres", sets: 2, reps: "10-12", restSeconds: 75 },
      { slug: "ponte-gluteo", sets: 3, reps: "12", restSeconds: 60 },
      { slug: "cadeira-extensora", sets: 2, reps: "12", restSeconds: 60 },
      { slug: "dead-bug", sets: 3, reps: "10", restSeconds: 45 },
    ],
  },
  {
    key: "acad-sup",
    name: "Superiores",
    focus: "Peito, costas, ombros e braços",
    color: "blue",
    kind: "forca",
    notes: STRENGTH_NOTES,
    items: [
      { slug: "supino-reto-barra", sets: 4, reps: "8-10", restSeconds: 90 },
      { slug: "puxada-frontal", sets: 4, reps: "8-10", restSeconds: 90 },
      { slug: "supino-inclinado-halteres", sets: 3, reps: "10", restSeconds: 75 },
      { slug: "remada-unilateral-halter", sets: 3, reps: "10 cada lado", restSeconds: 75 },
      { slug: "elevacao-lateral", sets: 3, reps: "12", restSeconds: 60 },
      { slug: "rosca-direta-halteres", sets: 2, reps: "12", restSeconds: 60 },
      { slug: "triceps-polia", sets: 2, reps: "12", restSeconds: 60 },
    ],
  },
  {
    key: "acad-inf",
    name: "Inferiores e core",
    focus: "Pernas, glúteos e abdômen",
    color: "violet",
    kind: "forca",
    notes: STRENGTH_NOTES,
    items: [
      { slug: "agachamento-livre-barra", sets: 4, reps: "8-10", restSeconds: 120, notes: "Com as travas de segurança do rack." },
      { slug: "terra-romeno-halteres", sets: 3, reps: "10", restSeconds: 90 },
      { slug: "leg-press", sets: 3, reps: "12", restSeconds: 90 },
      { slug: "elevacao-pelvica-banco", sets: 3, reps: "10-12", restSeconds: 75 },
      { slug: "panturrilha-em-pe", sets: 3, reps: "15", restSeconds: 60 },
      { slug: "prancha-lateral", sets: 3, reps: "30s cada lado", restSeconds: 45 },
    ],
  },
  {
    key: "acad-push",
    name: "Empurrar",
    focus: "Peito, ombros e tríceps",
    color: "blue",
    kind: "forca",
    notes: STRENGTH_NOTES,
    items: [
      { slug: "supino-reto-barra", sets: 4, reps: "6-8", restSeconds: 120 },
      { slug: "supino-inclinado-halteres", sets: 3, reps: "8-10", restSeconds: 90 },
      { slug: "desenvolvimento-halteres", sets: 3, reps: "8-10", restSeconds: 90 },
      { slug: "crucifixo-maquina", sets: 3, reps: "12", restSeconds: 60 },
      { slug: "elevacao-lateral", sets: 3, reps: "12-15", restSeconds: 60 },
      { slug: "triceps-polia", sets: 3, reps: "10-12", restSeconds: 60 },
    ],
  },
  {
    key: "acad-pull",
    name: "Puxar",
    focus: "Costas, posterior de ombros e bíceps",
    color: "cyan",
    kind: "forca",
    notes: STRENGTH_NOTES,
    items: [
      { slug: "barra-fixa-assistida", sets: 4, reps: "6-8", restSeconds: 120 },
      { slug: "remada-curvada-halteres", sets: 3, reps: "8-10", restSeconds: 90 },
      { slug: "puxada-frontal", sets: 3, reps: "10", restSeconds: 90 },
      { slug: "face-pull", sets: 3, reps: "15", restSeconds: 60 },
      { slug: "rosca-direta-halteres", sets: 3, reps: "10-12", restSeconds: 60 },
      { slug: "superman", sets: 3, reps: "12", restSeconds: 45 },
    ],
  },
  {
    key: "acad-legs",
    name: "Pernas",
    focus: "Quadríceps, posteriores, glúteos e panturrilhas",
    color: "violet",
    kind: "forca",
    notes: STRENGTH_NOTES,
    items: [
      { slug: "agachamento-livre-barra", sets: 4, reps: "6-8", restSeconds: 150, notes: "Com as travas de segurança do rack." },
      { slug: "terra-romeno-halteres", sets: 3, reps: "8-10", restSeconds: 120 },
      { slug: "agachamento-bulgaro", sets: 3, reps: "8 cada perna", restSeconds: 90 },
      { slug: "elevacao-pelvica-banco", sets: 3, reps: "10", restSeconds: 90 },
      { slug: "mesa-flexora", sets: 3, reps: "12", restSeconds: 60 },
      { slug: "panturrilha-em-pe", sets: 4, reps: "12-15", restSeconds: 60 },
    ],
  },

  /* -------------------------------------------------------------------- Casa */
  {
    key: "casa-ini",
    name: "Casa — corpo inteiro",
    focus: "Força e condicionamento sem equipamento",
    color: "blue",
    kind: "forca",
    notes: HOME_NOTES,
    items: [
      { slug: "agachamento-peso-corporal", sets: 3, reps: "10-12", restSeconds: 60 },
      { slug: "flexao-inclinada", sets: 3, reps: "8-10", restSeconds: 60 },
      { slug: "ponte-gluteo", sets: 3, reps: "12", restSeconds: 45 },
      { slug: "afundo-reverso", sets: 2, reps: "8 cada perna", restSeconds: 60 },
      { slug: "bird-dog", sets: 2, reps: "8 cada lado", restSeconds: 45 },
      { slug: "prancha-frontal", sets: 3, reps: "20s", restSeconds: 45 },
    ],
  },
  {
    key: "casa-a",
    name: "Casa — força A",
    focus: "Pernas, peito e abdômen",
    color: "cyan",
    kind: "forca",
    notes: HOME_NOTES,
    items: [
      { slug: "agachamento-peso-corporal", sets: 4, reps: "15", restSeconds: 60 },
      { slug: "flexao-bracos", sets: 4, reps: "8-12", restSeconds: 75, notes: "Use a versão inclinada se precisar." },
      { slug: "agachamento-bulgaro", sets: 3, reps: "8 cada perna", restSeconds: 75 },
      { slug: "triceps-banco", sets: 3, reps: "10", restSeconds: 60 },
      { slug: "elevacao-pernas-solo", sets: 3, reps: "10", restSeconds: 45 },
      { slug: "prancha-lateral", sets: 2, reps: "30s cada lado", restSeconds: 45 },
    ],
  },
  {
    key: "casa-b",
    name: "Casa — força B",
    focus: "Glúteos, costas e estabilidade",
    color: "violet",
    kind: "forca",
    notes: HOME_NOTES,
    items: [
      { slug: "afundo-reverso", sets: 3, reps: "10 cada perna", restSeconds: 60 },
      { slug: "remada-elastico", sets: 4, reps: "12-15", restSeconds: 60 },
      { slug: "ponte-gluteo", sets: 4, reps: "15", restSeconds: 45 },
      { slug: "step-up", sets: 3, reps: "10 cada perna", restSeconds: 60, notes: "Degrau firme e baixo." },
      { slug: "superman", sets: 3, reps: "12", restSeconds: 45 },
      { slug: "dead-bug", sets: 3, reps: "10", restSeconds: 45 },
    ],
  },
  {
    key: "casa-circuito",
    name: "Casa — circuito intenso",
    focus: "Condicionamento e força em circuito",
    color: "amber",
    kind: "circuito",
    notes: `${HOME_NOTES} Faça os exercícios em sequência com pouco descanso e descanse 2 minutos ao fim de cada volta.`,
    items: [
      { slug: "burpee", sets: 4, reps: "10", restSeconds: 30 },
      { slug: "agachamento-peso-corporal", sets: 4, reps: "20", restSeconds: 30 },
      { slug: "flexao-bracos", sets: 4, reps: "12-15", restSeconds: 30 },
      { slug: "escalador", sets: 4, reps: "40s", restSeconds: 30 },
      { slug: "afundo-reverso", sets: 4, reps: "12 cada perna", restSeconds: 30 },
      { slug: "prancha-frontal", sets: 4, reps: "45s", restSeconds: 60 },
    ],
  },

  /* --------------------------------------------------------------- Aeróbico */
  {
    key: "cardio-leve",
    name: "Aeróbico leve",
    focus: "Caminhada e mobilidade para criar o hábito",
    color: "green",
    kind: "aerobico",
    notes: CARDIO_NOTES,
    items: [
      { slug: "caminhada-rapida", sets: 1, reps: "20-30 min", restSeconds: 0 },
      { slug: "alongamento-panturrilha", sets: 1, reps: "30s cada perna", restSeconds: 0 },
      { slug: "alongamento-quadriceps", sets: 1, reps: "30s cada perna", restSeconds: 0 },
    ],
  },
  {
    key: "cardio-intervalado",
    name: "Aeróbico intervalado",
    focus: "Trote e caminhada alternados",
    color: "green",
    kind: "aerobico",
    notes: CARDIO_NOTES,
    items: [
      { slug: "caminhada-rapida", sets: 1, reps: "5 min (aquecimento)", restSeconds: 0 },
      { slug: "corrida-intervalada", sets: 6, reps: "1 min trote + 2 min caminhada", restSeconds: 0 },
      { slug: "alongamento-panturrilha", sets: 1, reps: "30s cada perna", restSeconds: 0 },
    ],
  },
  {
    key: "cardio-continuo",
    name: "Aeróbico contínuo",
    focus: "Resistência: corrida, bicicleta ou elíptico",
    color: "green",
    kind: "aerobico",
    notes: CARDIO_NOTES,
    items: [
      { slug: "corrida-leve", sets: 1, reps: "30-40 min", restSeconds: 0, notes: "Pode trocar por bicicleta, elíptico ou natação." },
      { slug: "alongamento-flexor-quadril", sets: 1, reps: "30s cada lado", restSeconds: 0 },
      { slug: "alongamento-panturrilha", sets: 1, reps: "30s cada perna", restSeconds: 0 },
    ],
  },

  /* ------------------------------------------------------------- Alongamento */
  {
    key: "alongamento",
    name: "Alongamento e mobilidade",
    focus: "15 minutos para soltar o corpo",
    color: "violet",
    kind: "alongamento",
    notes: STRETCH_NOTES,
    items: [
      { slug: "gato-camelo", sets: 1, reps: "10", restSeconds: 0 },
      { slug: "mobilidade-toracica-open-book", sets: 1, reps: "8 cada lado", restSeconds: 0 },
      { slug: "alongamento-flexor-quadril", sets: 1, reps: "30s cada lado", restSeconds: 0 },
      { slug: "alongamento-gluteo-figura-4", sets: 1, reps: "30s cada lado", restSeconds: 0 },
      { slug: "alongamento-posterior-faixa", sets: 1, reps: "30s cada perna", restSeconds: 0 },
      { slug: "alongamento-peitoral", sets: 1, reps: "30s cada lado", restSeconds: 0 },
      { slug: "postura-crianca", sets: 1, reps: "45s", restSeconds: 0 },
    ],
  },
];

export const TEMPLATE_BY_KEY = new Map(PLAN_TEMPLATES.map((t) => [t.key, t]));

/** Conjunto de planos recomendado para um nível e local: `rotation` alterna nos dias de treino. */
export type TemplateSet = {
  key: string;
  name: string;
  description: string;
  rotation: string[];
  /** Planos sem dia fixo, para usar quando quiser (aeróbico, alongamento). */
  extras: string[];
};

const SETS: Record<"academia" | "casa" | "ar_livre", Record<ExperienceLevel, TemplateSet>> = {
  academia: {
    iniciante: {
      key: "academia-iniciante",
      name: "Academia · iniciante",
      description: "Dois treinos de corpo inteiro alternados, com aeróbico leve e alongamento.",
      rotation: ["acad-fb-a", "acad-fb-b"],
      extras: ["cardio-leve", "alongamento"],
    },
    intermediario: {
      key: "academia-intermediario",
      name: "Academia · intermediário",
      description: "Superiores e inferiores alternados, com aeróbico intervalado e alongamento.",
      rotation: ["acad-sup", "acad-inf"],
      extras: ["cardio-intervalado", "alongamento"],
    },
    avancado: {
      key: "academia-avancado",
      name: "Academia · avançado",
      description: "Divisão empurrar, puxar e pernas, com aeróbico contínuo e alongamento.",
      rotation: ["acad-push", "acad-pull", "acad-legs"],
      extras: ["cardio-continuo", "alongamento"],
    },
  },
  casa: {
    iniciante: {
      key: "casa-iniciante",
      name: "Casa · iniciante",
      description: "Treino de corpo inteiro sem equipamento, caminhada e alongamento.",
      rotation: ["casa-ini"],
      extras: ["cardio-leve", "alongamento"],
    },
    intermediario: {
      key: "casa-intermediario",
      name: "Casa · intermediário",
      description: "Dois treinos de força em casa alternados, aeróbico intervalado e alongamento.",
      rotation: ["casa-a", "casa-b"],
      extras: ["cardio-intervalado", "alongamento"],
    },
    avancado: {
      key: "casa-avancado",
      name: "Casa · avançado",
      description: "Força em casa e circuito intenso alternados, com aeróbico e alongamento.",
      rotation: ["casa-a", "casa-circuito", "casa-b"],
      extras: ["cardio-continuo", "alongamento"],
    },
  },
  ar_livre: {
    iniciante: {
      key: "ar-livre-iniciante",
      name: "Ao ar livre · iniciante",
      description: "Caminhada e treino de corpo inteiro em praça ou parque, com alongamento.",
      rotation: ["cardio-leve", "casa-ini"],
      extras: ["alongamento"],
    },
    intermediario: {
      key: "ar-livre-intermediario",
      name: "Ao ar livre · intermediário",
      description: "Corrida intervalada e força com o peso do corpo alternadas.",
      rotation: ["cardio-intervalado", "casa-a"],
      extras: ["alongamento"],
    },
    avancado: {
      key: "ar-livre-avancado",
      name: "Ao ar livre · avançado",
      description: "Corrida contínua e circuito intenso alternados.",
      rotation: ["cardio-continuo", "casa-circuito"],
      extras: ["alongamento"],
    },
  },
};

/** Todos os conjuntos, para a tela de planos prontos. */
export const TEMPLATE_SETS: TemplateSet[] = Object.values(SETS).flatMap((byLevel) => Object.values(byLevel));

export function templateSetFor(place: TrainingPlace | string, level: ExperienceLevel | string): TemplateSet {
  const lvl = (["iniciante", "intermediario", "avancado"].includes(level) ? level : "iniciante") as ExperienceLevel;
  if (place === "casa") return SETS.casa[lvl];
  if (place === "ar_livre") return SETS.ar_livre[lvl];
  if (place === "misto") {
    const gym = SETS.academia[lvl];
    const home = SETS.casa[lvl];
    return { ...gym, key: `misto-${lvl}`, name: `Academia e casa · ${gym.name.split("· ")[1]}`, extras: [...new Set([home.rotation[0], ...gym.extras])] };
  }
  return SETS.academia[lvl];
}

export function findTemplateSet(key: string): TemplateSet | null {
  const fixed = TEMPLATE_SETS.find((s) => s.key === key);
  if (fixed) return fixed;
  const misto = /^misto-(iniciante|intermediario|avancado)$/.exec(key);
  return misto ? templateSetFor("misto", misto[1]) : null;
}

/**
 * Distribui os planos da rotação nos dias de treino (em ordem: seg → dom) e deixa os extras
 * sem dia fixo. Ex.: rotação A/B em seg, qua, sex → A: seg e sex; B: qua.
 */
export function assignWeekdays(set: TemplateSet, trainingDays: number[]): Array<{ key: string; weekdays: number[] }> {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const days = [...new Set(trainingDays)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const out = set.rotation.map((key) => ({ key, weekdays: [] as number[] }));
  days.forEach((day, i) => out[i % out.length]!.weekdays.push(day));
  for (const key of set.extras) if (!out.some((o) => o.key === key)) out.push({ key, weekdays: [] });
  return out;
}
