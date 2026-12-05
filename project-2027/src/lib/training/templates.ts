/**
 * Modelos de ficha para a fase de preparação (academia 3x por semana), pensados para um atleta
 * adolescente de saltos ornamentais. São pontos de partida conservadores: o instrutor deve
 * revisar exercícios, cargas e volumes antes do uso. As cargas começam vazias de propósito.
 */

export type TemplateItem = {
  slug: string;
  sets: number;
  reps: string;
  restSeconds: number;
  notes?: string;
};

export type PlanTemplate = {
  key: string;
  name: string;
  focus: string;
  weekday: number;
  color: string;
  notes: string;
  items: TemplateItem[];
};

const COMMON_NOTES =
  "Aquecimento de 8 a 10 minutos (bicicleta leve + rotina de mobilidade do app). Cargas definidas com o instrutor. " +
  "Aumente a carga só depois de completar todas as séries com técnica perfeita em duas sessões seguidas. Pare se sentir dor.";

export const PLAN_TEMPLATES: PlanTemplate[] = [
  {
    key: "A",
    name: "Ficha A — Potência de pernas e core",
    focus: "Impulsão, aterrissagem e posição corporal",
    weekday: 1,
    color: "blue",
    notes: COMMON_NOTES,
    items: [
      { slug: "agachamento-goblet", sets: 3, reps: "8-10", restSeconds: 90, notes: "Técnica antes de carga." },
      { slug: "afundo-alternado", sets: 3, reps: "8 cada perna", restSeconds: 75 },
      { slug: "ponte-gluteo", sets: 3, reps: "12", restSeconds: 60 },
      { slug: "panturrilha-em-pe", sets: 3, reps: "15", restSeconds: 60 },
      { slug: "salto-vertical-contramovimento", sets: 3, reps: "5", restSeconds: 90, notes: "Descanso completo; foco na aterrissagem." },
      { slug: "prancha-frontal", sets: 3, reps: "30s", restSeconds: 45 },
      { slug: "canoinha-hollow", sets: 3, reps: "20s", restSeconds: 45 },
    ],
  },
  {
    key: "B",
    name: "Ficha B — Tronco, ombros e postura",
    focus: "Estabilidade de ombros e força de puxar/empurrar",
    weekday: 3,
    color: "cyan",
    notes: COMMON_NOTES,
    items: [
      { slug: "remada-baixa", sets: 3, reps: "10-12", restSeconds: 75 },
      { slug: "puxada-frontal", sets: 3, reps: "10", restSeconds: 75 },
      { slug: "desenvolvimento-halteres", sets: 3, reps: "10", restSeconds: 75, notes: "Carga leve; sem dor no ombro." },
      { slug: "flexao-bracos", sets: 3, reps: "8-12", restSeconds: 60, notes: "Inclinada se necessário." },
      { slug: "face-pull", sets: 3, reps: "15", restSeconds: 45 },
      { slug: "rotacao-externa-elastico", sets: 2, reps: "15", restSeconds: 45 },
      { slug: "ytw-inclinado", sets: 2, reps: "8 de cada letra", restSeconds: 45 },
      { slug: "dead-bug", sets: 3, reps: "10", restSeconds: 45 },
    ],
  },
  {
    key: "C",
    name: "Ficha C — Corpo inteiro e estabilidade",
    focus: "Cadeia posterior, força unilateral e anti-rotação",
    weekday: 5,
    color: "violet",
    notes: COMMON_NOTES,
    items: [
      { slug: "terra-romeno-halteres", sets: 3, reps: "10", restSeconds: 90 },
      { slug: "step-up", sets: 3, reps: "8 cada perna", restSeconds: 75 },
      { slug: "agachamento-bulgaro", sets: 2, reps: "8 cada perna", restSeconds: 75, notes: "Comece sem carga." },
      { slug: "pallof-press", sets: 3, reps: "10 cada lado", restSeconds: 45 },
      { slug: "prancha-lateral", sets: 3, reps: "20s cada lado", restSeconds: 45 },
      { slug: "superman", sets: 3, reps: "12", restSeconds: 45 },
      { slug: "pogo-jumps", sets: 3, reps: "10", restSeconds: 75, notes: "Baixa amplitude, contato rápido." },
    ],
  },
];
