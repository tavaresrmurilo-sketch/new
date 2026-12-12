/**
 * Geometria das demonstrações animadas: uma figura articulada em vista lateral. Quadril, tronco,
 * mãos e pés vêm do padrão do movimento; joelhos e cotovelos são calculados por cinemática
 * inversa de dois segmentos, então coxa, canela, braço e antebraço mantêm sempre o mesmo
 * comprimento. Módulo puro (sem React), testado em tests/unit/exercise-demo.test.ts.
 */
import type { DemoPattern, Pose, Vec } from "@/lib/training/demo-patterns";

export const BODY = { thigh: 36, shin: 36, torso: 44, upper: 26, fore: 25, head: 9, neckToShoulder: 4 } as const;

export const GROUND_Y = 180;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpVec = (a: Vec, b: Vec, t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/**
 * Articulação do meio (joelho ou cotovelo) entre `root` e `end`, com segmentos de comprimento
 * `a` e `b`, dobrando para o lado `bend`. Se a ponta estiver longe demais, o membro fica esticado
 * na direção dela.
 */
export function solveJoint(root: Vec, end: Vec, a: number, b: number, bend: 1 | -1): Vec {
  const dx = end[0] - root[0];
  const dy = end[1] - root[1];
  const dist = Math.max(1e-6, Math.min(Math.hypot(dx, dy), a + b - 1e-3));
  const angle = Math.atan2(dy, dx);
  const cos = Math.max(-1, Math.min(1, (a * a + dist * dist - b * b) / (2 * a * dist)));
  const offset = Math.acos(cos) * bend;
  return [root[0] + a * Math.cos(angle + offset), root[1] + a * Math.sin(angle + offset)];
}

/** Ponta do membro alcançável: se o alvo estiver além do comprimento total, fica no limite. */
function reach(root: Vec, target: Vec, length: number): Vec {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const dist = Math.hypot(dx, dy);
  if (dist <= length) return target;
  return [root[0] + (dx / dist) * length, root[1] + (dy / dist) * length];
}

export type Skeleton = {
  hip: Vec;
  neck: Vec;
  shoulder: Vec;
  head: Vec;
  legs: Array<{ knee: Vec; ankle: Vec; toe: Vec }>;
  arms: Array<{ elbow: Vec; hand: Vec }>;
};

export function buildSkeleton(pose: Pose): Skeleton {
  const rad = (pose.torso * Math.PI) / 180;
  const neck: Vec = pose.neck ?? [pose.hip[0] + BODY.torso * Math.sin(rad), pose.hip[1] - BODY.torso * Math.cos(rad)];
  const len = Math.hypot(neck[0] - pose.hip[0], neck[1] - pose.hip[1]) || 1;
  const unit: Vec = [(neck[0] - pose.hip[0]) / len, (neck[1] - pose.hip[1]) / len];
  const shoulder: Vec = [neck[0] - unit[0] * BODY.neckToShoulder, neck[1] - unit[1] * BODY.neckToShoulder];
  const head: Vec = [neck[0] + unit[0] * (BODY.head + 3), neck[1] + unit[1] * (BODY.head + 3)];
  const ground = pose.ground ?? GROUND_Y;
  const legs = pose.feet.map((foot, i) => {
    const ankle = reach(pose.hip, foot, BODY.thigh + BODY.shin - 1e-3);
    const knee = solveJoint(pose.hip, ankle, BODY.thigh, BODY.shin, pose.kneeBend?.[i] ?? -1);
    const toe: Vec = pose.toes?.[i] ?? [ankle[0] + 13, Math.max(ankle[1], ground)];
    return { knee, ankle, toe };
  });
  const targets: Vec[] = pose.armAngles
    ? pose.armAngles.map(([deg, dist]) => [shoulder[0] + dist * Math.sin((deg * Math.PI) / 180), shoulder[1] + dist * Math.cos((deg * Math.PI) / 180)])
    : pose.hands;
  const arms = targets.map((target, i) => {
    const hand = reach(shoulder, target, BODY.upper + BODY.fore - 1e-3);
    return { elbow: solveJoint(shoulder, hand, BODY.upper, BODY.fore, pose.elbowBend?.[i] ?? 1), hand };
  });
  return { hip: pose.hip, neck, shoulder, head, legs, arms };
}

export function interpolatePose(a: Pose, b: Pose, t: number): Pose {
  return {
    ...a,
    hip: lerpVec(a.hip, b.hip, t),
    torso: lerp(a.torso, b.torso, t),
    neck: a.neck && b.neck ? lerpVec(a.neck, b.neck, t) : undefined,
    feet: a.feet.map((f, i) => lerpVec(f, b.feet[i] ?? f, t)),
    hands: a.hands.map((h, i) => lerpVec(h, b.hands[i] ?? h, t)),
    toes: a.toes && b.toes ? a.toes.map((v, i) => lerpVec(v, b.toes![i] ?? v, t)) : a.toes,
    armAngles:
      a.armAngles && b.armAngles
        ? a.armAngles.map(([deg, dist], i): [number, number] => [lerp(deg, b.armAngles![i]?.[0] ?? deg, t), lerp(dist, b.armAngles![i]?.[1] ?? dist, t)])
        : a.armAngles,
  };
}

const ease = (t: number) => 0.5 - Math.cos(Math.PI * t) / 2;

/**
 * Posição no ciclo `phase` (0 a 1): vai da inicial à final na primeira metade e volta na
 * segunda, com uma pausa curta em cada ponta.
 */
export function poseAt(pattern: DemoPattern, phase: number): Pose {
  const p = ((phase % 1) + 1) % 1;
  const tri = p < 0.5 ? p * 2 : 2 - p * 2;
  const k = ease(Math.min(1, Math.max(0, (tri - 0.08) / 0.84)));
  return interpolatePose(pattern.start, pattern.end, k);
}
