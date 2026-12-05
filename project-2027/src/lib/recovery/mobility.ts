/**
 * Rotinas de mobilidade guiadas. Movimentos suaves, sem dor, para preparar o corpo antes da
 * academia e ajudar na recuperação. Siga as orientações do técnico e do fisioterapeuta.
 */

export type MobilityStep = {
  name: string;
  durationSec: number;
  cue: string;
};

export type MobilityRoutine = {
  slug: string;
  name: string;
  when: string;
  focus: string;
  steps: MobilityStep[];
};

export const MOBILITY_ROUTINES: MobilityRoutine[] = [
  {
    slug: "ombros-toracica",
    name: "Ombros e coluna torácica",
    when: "Antes da academia ou do treino de saídas",
    focus: "Preparar ombros e coluna para movimentos acima da cabeça e entradas.",
    steps: [
      { name: "Círculos de braço", durationSec: 45, cue: "Comece com círculos pequenos e aumente aos poucos, nos dois sentidos." },
      { name: "Gato-camelo", durationSec: 60, cue: "Em quatro apoios, arredonde e estenda a coluna devagar, acompanhando a respiração." },
      { name: "Rotação torácica (open book) — lado direito", durationSec: 45, cue: "Abra o braço girando o tronco e acompanhe a mão com o olhar." },
      { name: "Rotação torácica (open book) — lado esquerdo", durationSec: 45, cue: "Joelhos juntos no chão, gire só até onde for confortável." },
      { name: "Deslizamento na parede", durationSec: 60, cue: "Braços em W colados na parede, deslize até um Y sem perder o contato." },
      { name: "Passagem com elástico ou bastão", durationSec: 60, cue: "Pegada bem aberta, leve os braços estendidos de frente para trás sem forçar." },
      { name: "Alongamento de peitoral na parede", durationSec: 60, cue: "Antebraço na parede, gire o corpo para o lado oposto. 30 segundos de cada lado." },
    ],
  },
  {
    slug: "quadril-posterior",
    name: "Quadril e posteriores",
    when: "Antes dos treinos de pernas e de posições carpada/grupada",
    focus: "Amplitude de quadril e flexibilidade para a posição carpada.",
    steps: [
      { name: "Mobilidade 90/90", durationSec: 60, cue: "Troque o lado dos joelhos devagar, mantendo o tronco alto." },
      { name: "Avanço com rotação — direita", durationSec: 45, cue: "Passo à frente, mão no chão por dentro do pé e gire o tronco abrindo o braço." },
      { name: "Avanço com rotação — esquerda", durationSec: 45, cue: "Respire fundo em cada rotação." },
      { name: "Flexor do quadril ajoelhado — direita", durationSec: 40, cue: "Contraia o glúteo da perna de trás e leve o quadril levemente à frente." },
      { name: "Flexor do quadril ajoelhado — esquerda", durationSec: 40, cue: "Tronco ereto, sem arquear a lombar." },
      { name: "Ponte de glúteo", durationSec: 45, cue: "Suba e desça devagar, segurando 1 segundo no topo." },
      { name: "Posterior de coxa com faixa — direita", durationSec: 40, cue: "Perna estendida, alongamento confortável." },
      { name: "Posterior de coxa com faixa — esquerda", durationSec: 40, cue: "Solte o ar e relaxe a cada respiração." },
    ],
  },
  {
    slug: "tornozelos-pes",
    name: "Tornozelos e pés",
    when: "Antes de pliometria e de treinos no trampolim",
    focus: "Tornozelos preparados para impulsão e aterrissagem.",
    steps: [
      { name: "Círculos de tornozelo", durationSec: 45, cue: "Sentado ou em pé, desenhe círculos amplos com cada pé." },
      { name: "Joelho à parede — direita", durationSec: 45, cue: "Leve o joelho até a parede sem tirar o calcanhar do chão." },
      { name: "Joelho à parede — esquerda", durationSec: 45, cue: "Afaste o pé da parede aos poucos." },
      { name: "Elevação lenta de panturrilha", durationSec: 60, cue: "Suba em 2 segundos, desça em 3 segundos." },
      { name: "Caminhada na ponta dos pés", durationSec: 45, cue: "Passos curtos, calcanhares altos." },
      { name: "Alongamento de panturrilha na parede", durationSec: 60, cue: "Perna de trás estendida, calcanhar no chão. 30 segundos de cada lado." },
    ],
  },
  {
    slug: "punhos-maos",
    name: "Punhos e mãos",
    when: "Antes de paradas de mão e treinos de entrada",
    focus: "Punhos aquecidos para apoios e para a entrada de mãos.",
    steps: [
      { name: "Círculos de punho", durationSec: 40, cue: "Dedos entrelaçados, gire nos dois sentidos." },
      { name: "Abrir e fechar as mãos", durationSec: 30, cue: "Abra bem os dedos e feche com firmeza." },
      { name: "Extensão de punho em quatro apoios", durationSec: 45, cue: "Dedos para a frente, leve o peso suavemente sobre as mãos." },
      { name: "Flexão de punho em quatro apoios", durationSec: 45, cue: "Dorso das mãos no chão, carga leve." },
      { name: "Alongamento de antebraço", durationSec: 60, cue: "Braço estendido, puxe os dedos para trás com a outra mão. 30 segundos de cada lado." },
    ],
  },
  {
    slug: "recuperacao-ativa",
    name: "Recuperação ativa",
    when: "Dias de descanso ou após um treino intenso",
    focus: "Soltar o corpo, respirar e favorecer a recuperação.",
    steps: [
      { name: "Respiração diafragmática", durationSec: 90, cue: "Deitado, mão na barriga: inspire em 4 tempos, expire em 6." },
      { name: "Gato-camelo", durationSec: 60, cue: "Movimento lento, sem pressa." },
      { name: "Postura da criança", durationSec: 60, cue: "Quadril nos calcanhares, braços à frente, relaxe os ombros." },
      { name: "Rotação torácica deitado", durationSec: 90, cue: "45 segundos para cada lado, joelhos juntos." },
      { name: "Mobilidade 90/90", durationSec: 60, cue: "Troque de lado com calma." },
      { name: "Posterior de coxa com faixa", durationSec: 90, cue: "45 segundos em cada perna." },
      { name: "Pernas na parede", durationSec: 120, cue: "Deitado com as pernas apoiadas na parede, respiração tranquila." },
    ],
  },
  {
    slug: "volta-a-calma",
    name: "Volta à calma pós-treino",
    when: "Logo depois da academia",
    focus: "Baixar a frequência cardíaca e alongar o que foi trabalhado.",
    steps: [
      { name: "Caminhada leve", durationSec: 90, cue: "Respire pelo nariz, ritmo tranquilo." },
      { name: "Alongamento de quadríceps em pé", durationSec: 60, cue: "Segure o pé atrás, joelhos juntos. 30 segundos de cada lado." },
      { name: "Alongamento de posterior em pé", durationSec: 60, cue: "Calcanhar à frente, quadril para trás, costas retas." },
      { name: "Alongamento de peitoral", durationSec: 60, cue: "30 segundos de cada lado na parede." },
      { name: "Alongamento de dorsal", durationSec: 60, cue: "Segure em um apoio e leve o quadril para trás." },
      { name: "Respiração final", durationSec: 60, cue: "Inspire em 4, segure 2, solte em 6." },
    ],
  },
];

export function routineDurationMin(routine: MobilityRoutine): number {
  return Math.max(1, Math.round(routine.steps.reduce((sum, s) => sum + s.durationSec, 0) / 60));
}

export function findRoutine(slug: string): MobilityRoutine | undefined {
  return MOBILITY_ROUTINES.find((r) => r.slug === slug);
}
