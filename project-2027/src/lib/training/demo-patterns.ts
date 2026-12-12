/**
 * Movimentos das demonstrações animadas — desenho próprio do PROJECT 2027, sem imagens de
 * terceiros. Vista lateral, de frente para a direita, chão em y = 180 numa área de 200 × 200.
 * Cada padrão tem a posição inicial e a final; a animação vai e volta entre elas. Medidas do
 * corpo e cálculo das articulações em demo-geometry.ts.
 */

export type Vec = [number, number];

export type Pose = {
  hip: Vec;
  /** Inclinação do tronco em graus a partir da vertical (+ = para a frente). */
  torso: number;
  /** Posição do pescoço (deitado): substitui `torso`. */
  neck?: Vec;
  /** Tornozelos: [perna da frente da cena, perna do fundo]. */
  feet: Vec[];
  /** Mãos: [braço da frente, braço do fundo]. */
  hands: Vec[];
  /**
   * Alternativa a `hands` para braços que giram no ombro (pendurados ou balançando): ângulo em
   * graus a partir da vertical para baixo (+ = para a frente) e distância ombro–mão.
   */
  armAngles?: Array<[number, number]>;
  toes?: Vec[];
  kneeBend?: Array<1 | -1>;
  elbowBend?: Array<1 | -1>;
  ground?: number;
};

export type DemoProp = "barra" | "halter" | "banco" | "kettlebell";

export type DemoPattern = { start: Pose; end: Pose; cue: string; period?: number; props?: DemoProp[]; bench?: [number, number, number] };

const STAND_FEET: Vec[] = [
  [100, 180],
  [94, 180],
];

export const DEMO_PATTERNS: Record<string, DemoPattern> = {
  agachamento: {
    cue: "Desça como se fosse sentar, joelhos na direção dos pés e coluna neutra; suba empurrando o chão.",
    start: { hip: [96, 108], torso: 4, feet: STAND_FEET, hands: [[146, 70], [140, 72]] },
    end: { hip: [80, 140], torso: 38, feet: STAND_FEET, hands: [[150, 106], [144, 108]] },
  },
  "agachamento-carga": {
    cue: "Carga junto ao peito, tronco firme; desça controlando e suba sem deixar os joelhos caírem para dentro.",
    props: ["halter"],
    start: { hip: [96, 108], torso: 4, feet: STAND_FEET, hands: [[108, 84], [106, 86]] },
    end: { hip: [80, 140], torso: 38, feet: STAND_FEET, hands: [[114, 124], [112, 126]] },
  },
  avanco: {
    cue: "Passo largo, tronco ereto; desça até os dois joelhos ficarem perto de 90° e volte empurrando com a perna da frente.",
    start: { hip: [98, 112], torso: 0, feet: [[122, 180], [74, 180]], hands: [[104, 114], [100, 116]] },
    end: { hip: [98, 140], torso: 0, feet: [[122, 180], [74, 180]], hands: [[104, 142], [100, 144]] },
  },
  flexao: {
    cue: "Corpo alinhado da cabeça aos pés; desça o peito controlando e empurre o chão. Comece com os joelhos apoiados, se precisar.",
    // Corpo reto apoiado na ponta dos pés: braços estendidos no alto, peito perto do chão embaixo.
    start: { hip: [92.2, 143.7], torso: 0, neck: [132.7, 126.4], feet: [[26, 172], [28, 171.5]], toes: [[20, 180], [22, 180]], hands: [[129, 178], [125, 178]] },
    end: { hip: [97.8, 166.9], torso: 0, neck: [141.7, 163.7], feet: [[26, 172], [28, 171.5]], toes: [[20, 180], [22, 180]], hands: [[129, 178], [125, 178]] },
  },
  supino: {
    cue: "Escápulas encaixadas no banco e pés no chão; desça a barra até o peito com controle e empurre para cima.",
    props: ["banco", "barra"],
    bench: [50, 150, 110],
    start: { hip: [84, 144], torso: 0, neck: [128, 144], feet: [[62, 180], [56, 180]], hands: [[124, 94], [120, 96]], kneeBend: [1, 1], elbowBend: [-1, -1] },
    end: { hip: [84, 144], torso: 0, neck: [128, 144], feet: [[62, 180], [56, 180]], hands: [[126, 132], [122, 134]], kneeBend: [1, 1], elbowBend: [-1, -1] },
  },
  remada: {
    cue: "Tronco inclinado e coluna neutra; puxe a carga em direção ao umbigo levando os cotovelos para trás.",
    props: ["halter"],
    start: { hip: [86, 110], torso: 70, feet: STAND_FEET, hands: [[126, 146], [124, 146]] },
    end: { hip: [86, 110], torso: 70, feet: STAND_FEET, hands: [[110, 120], [108, 122]] },
  },
  desenvolvimento: {
    cue: "Abdômen firme e sem arquear a lombar; empurre a carga para cima até estender os braços e desça devagar.",
    props: ["halter"],
    start: { hip: [96, 108], torso: 0, feet: STAND_FEET, hands: [[104, 64], [100, 66]] },
    end: { hip: [96, 108], torso: 0, feet: STAND_FEET, hands: [[98, 18], [96, 20]] },
  },
  puxada: {
    cue: "Peito aberto; puxe a barra até a parte de cima do peito levando os cotovelos para baixo, e volte controlando.",
    props: ["banco", "barra"],
    bench: [62, 140, 56],
    start: { hip: [90, 134], torso: -8, feet: [[124, 180], [118, 180]], hands: [[92, 44], [88, 46]] },
    end: { hip: [90, 134], torso: -8, feet: [[124, 180], [118, 180]], hands: [[100, 96], [96, 98]] },
  },
  rosca: {
    cue: "Cotovelos colados ao corpo; suba a carga dobrando só o cotovelo e desça devagar, sem balançar o tronco.",
    props: ["halter"],
    start: { hip: [96, 108], torso: 0, feet: STAND_FEET, hands: [[98, 118], [96, 118]] },
    end: { hip: [96, 108], torso: 0, feet: STAND_FEET, hands: [[108, 74], [106, 76]] },
  },
  triceps: {
    cue: "Cotovelos parados junto ao corpo; estenda os braços até o fim e volte com controle.",
    start: { hip: [96, 108], torso: 8, feet: STAND_FEET, hands: [[112, 90], [110, 92]] },
    end: { hip: [96, 108], torso: 8, feet: STAND_FEET, hands: [[110, 118], [108, 118]] },
  },
  ponte: {
    cue: "Pés apoiados e próximos do quadril; suba o quadril contraindo os glúteos, sem arquear a lombar.",
    start: { hip: [104, 174], torso: 0, neck: [150, 174], feet: [[74, 180], [70, 180]], hands: [[124, 178], [120, 178]], kneeBend: [1, 1] },
    end: { hip: [106, 150], torso: 0, neck: [150, 174], feet: [[74, 180], [70, 180]], hands: [[124, 178], [120, 178]], kneeBend: [1, 1] },
  },
  prancha: {
    cue: "Antebraços sob os ombros e corpo em linha reta; mantenha o abdômen firme e respire normalmente.",
    period: 3600,
    start: { hip: [94.4, 163], torso: 0, neck: [137.4, 153.9], feet: [[25, 178], [27, 177.5]], hands: [[156, 178], [152, 178]] },
    end: { hip: [94.4, 161], torso: 0, neck: [137.4, 152.4], feet: [[25, 178], [27, 177.5]], hands: [[156, 178], [152, 178]] },
  },
  abdominal: {
    cue: "Joelhos dobrados; tire só os ombros do chão contraindo o abdômen, sem puxar o pescoço.",
    start: { hip: [96, 174], torso: 0, neck: [140, 174], feet: [[68, 180], [64, 180]], hands: [[88, 172], [86, 172]], kneeBend: [1, 1] },
    end: { hip: [96, 174], torso: 0, neck: [132, 156], feet: [[68, 180], [64, 180]], hands: [[84, 150], [82, 150]], kneeBend: [1, 1] },
  },
  panturrilha: {
    cue: "Suba na ponta dos pés o mais alto possível, segure um instante e desça devagar.",
    start: { hip: [96, 108], torso: 0, feet: [[96, 180], [92, 180]], toes: [[109, 180], [105, 180]], hands: [[98, 117], [96, 117]] },
    end: { hip: [96, 97], torso: 0, feet: [[96, 169], [92, 169]], toes: [[109, 180], [105, 180]], hands: [[98, 106], [96, 106]] },
  },
  corrida: {
    cue: "Ritmo confortável: dá para conversar. Braços acompanham as pernas em movimentos alternados.",
    period: 1000,
    start: { hip: [96, 108.5], torso: 6, feet: [[116, 148], [94, 180]], hands: [[82, 104], [114, 92]] },
    end: { hip: [96, 108.5], torso: 6, feet: [[96, 180], [114, 148]], hands: [[114, 92], [82, 104]] },
  },
  salto: {
    cue: "Desça um pouco e salte estendendo quadril, joelhos e tornozelos; aterrisse suave, com os joelhos levemente dobrados.",
    period: 1500,
    start: { hip: [82, 136], torso: 30, feet: STAND_FEET, hands: [[78, 132], [74, 132]] },
    end: { hip: [96, 92], torso: 0, feet: [[100, 164], [94, 164]], toes: [[106, 174], [100, 174]], hands: [[100, 28], [96, 30]] },
  },
  "agachamento-barra": {
    cue: "Barra apoiada no alto das costas, cotovelos para baixo; desça como se fosse sentar e suba com o tronco firme.",
    props: ["barra"],
    start: { hip: [96, 108], torso: 4, feet: STAND_FEET, hands: [[96, 70], [94, 70]], elbowBend: [-1, -1] },
    end: { hip: [80, 140], torso: 38, feet: STAND_FEET, hands: [[101, 110], [99, 110]], elbowBend: [-1, -1] },
  },
  "terra-halteres": {
    cue: "Joelhos levemente dobrados, quadril para trás e coluna neutra; desça os halteres rente às pernas e suba contraindo os glúteos.",
    props: ["halter"],
    start: { hip: [96, 108], torso: 0, feet: STAND_FEET, hands: [], armAngles: [[2, 49], [2, 49]] },
    end: { hip: [82, 112], torso: 72, feet: STAND_FEET, hands: [], armAngles: [[-2, 49], [-2, 49]] },
  },
  "supino-halteres": {
    cue: "Escápulas encaixadas no banco e pés no chão; desça os halteres até a linha do peito com controle e empurre para cima.",
    props: ["banco", "halter"],
    bench: [50, 150, 110],
    start: { hip: [84, 144], torso: 0, neck: [128, 144], feet: [[62, 180], [56, 180]], hands: [[124, 94], [120, 96]], kneeBend: [1, 1], elbowBend: [-1, -1] },
    end: { hip: [84, 144], torso: 0, neck: [128, 144], feet: [[62, 180], [56, 180]], hands: [[126, 132], [122, 134]], kneeBend: [1, 1], elbowBend: [-1, -1] },
  },
  extensora: {
    cue: "Costas apoiadas e quadril no banco; estenda os joelhos até quase esticar e desça devagar, sem dar impulso.",
    props: ["banco"],
    bench: [60, 134, 48],
    start: { hip: [90, 128], torso: 0, feet: [[128, 164], [124, 164]], toes: [[140, 167], [136, 167]], hands: [[97, 134], [95, 134]] },
    end: { hip: [90, 128], torso: 0, feet: [[161, 124], [157, 124]], toes: [[162, 112], [158, 112]], hands: [[97, 134], [95, 134]] },
  },
  swing: {
    cue: "O movimento vem do quadril: leve o quadril para trás e depois estenda com força; os braços só acompanham até a altura do peito.",
    period: 1500,
    props: ["kettlebell"],
    start: { hip: [82, 112], torso: 62, feet: STAND_FEET, hands: [], armAngles: [[-35, 49], [-35, 49]] },
    end: { hip: [96, 108], torso: 0, feet: STAND_FEET, hands: [], armAngles: [[86, 49], [86, 49]] },
  },
  escalador: {
    cue: "Em prancha alta, mãos sob os ombros: leve um joelho de cada vez em direção ao peito, sem deixar o quadril subir.",
    period: 1000,
    start: { hip: [92.2, 143.7], torso: 0, neck: [132.7, 126.4], feet: [[26, 172], [92, 170]], toes: [[20, 180], [86, 180]], hands: [[129, 178], [125, 178]] },
    end: { hip: [92.2, 143.7], torso: 0, neck: [132.7, 126.4], feet: [[92, 170], [26, 172]], toes: [[86, 180], [20, 180]], hands: [[129, 178], [125, 178]] },
  },
};

/**
 * Exercícios da biblioteca com demonstração fiel ao movimento. Os demais (máquinas, movimentos
 * no plano frontal, variações muito diferentes) mostram só as instruções: melhor não ter
 * animação do que ter uma que ensine errado.
 */
const DEMO_BY_SLUG: Record<string, string> = {
  "agachamento-peso-corporal": "agachamento",
  "agachamento-goblet": "agachamento-carga",
  "agachamento-livre-barra": "agachamento-barra",
  "afundo-alternado": "avanco",
  "afundo-reverso": "avanco",
  "terra-romeno-halteres": "terra-halteres",
  "ponte-gluteo": "ponte",
  "panturrilha-em-pe": "panturrilha",
  "salto-vertical-contramovimento": "salto",
  "prancha-frontal": "prancha",
  "abdominal-supra": "abdominal",
  "remada-curvada-halteres": "remada",
  "puxada-frontal": "puxada",
  "flexao-bracos": "flexao",
  "supino-reto-barra": "supino",
  "supino-halteres": "supino-halteres",
  "triceps-polia": "triceps",
  "rosca-direta-halteres": "rosca",
  "desenvolvimento-halteres": "desenvolvimento",
  "cadeira-extensora": "extensora",
  "kettlebell-swing": "swing",
  escalador: "escalador",
  "corrida-leve": "corrida",
  "corrida-intervalada": "corrida",
};

export function demoPatternFor(slug: string | null | undefined): string | null {
  return slug ? (DEMO_BY_SLUG[slug] ?? null) : null;
}
