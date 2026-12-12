"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { buildSkeleton, GROUND_Y, poseAt, type Skeleton } from "@/lib/training/demo-geometry";
import { DEMO_PATTERNS, type DemoPattern, type Vec } from "@/lib/training/demo-patterns";

/**
 * Demonstração animada original (desenho próprio do PROJECT 2027, sem fotos ou vídeos de
 * terceiros): uma figura articulada mostra o movimento em vista lateral, indo e voltando entre a
 * posição inicial e a final. Com "reduzir movimento" ativado no aparelho, mostra as duas posições
 * paradas. Só anima enquanto está visível na tela.
 */

const NEAR = "var(--color-accent-bright)";
const FAR = "var(--color-accent-deep)";

function Limb({ from, to, width, color }: { from: Vec; to: Vec; width: number; color: string }) {
  return <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} style={{ stroke: color }} strokeWidth={width} strokeLinecap="round" />;
}

function Figure({ sk, gradientId, ghost = false }: { sk: Skeleton; gradientId: string; ghost?: boolean }) {
  const near = ghost ? "rgb(64 224 208 / 0.2)" : `url(#${gradientId})`;
  const far = ghost ? "rgb(64 224 208 / 0.12)" : FAR;
  const [nearLeg, farLeg] = sk.legs;
  const [nearArm, farArm] = sk.arms;
  return (
    <g>
      {/* Membros do lado de lá primeiro, mais escuros, para dar profundidade. */}
      {farLeg && (
        <>
          <Limb from={sk.hip} to={farLeg.knee} width={8} color={far} />
          <Limb from={farLeg.knee} to={farLeg.ankle} width={7} color={far} />
          <Limb from={farLeg.ankle} to={farLeg.toe} width={5} color={far} />
        </>
      )}
      {farArm && (
        <>
          <Limb from={sk.shoulder} to={farArm.elbow} width={7} color={far} />
          <Limb from={farArm.elbow} to={farArm.hand} width={6} color={far} />
        </>
      )}
      <Limb from={sk.hip} to={sk.neck} width={11} color={near} />
      {nearLeg && (
        <>
          <Limb from={sk.hip} to={nearLeg.knee} width={9} color={near} />
          <Limb from={nearLeg.knee} to={nearLeg.ankle} width={8} color={near} />
          <Limb from={nearLeg.ankle} to={nearLeg.toe} width={6} color={near} />
        </>
      )}
      {nearArm && (
        <>
          <Limb from={sk.shoulder} to={nearArm.elbow} width={8} color={near} />
          <Limb from={nearArm.elbow} to={nearArm.hand} width={7} color={near} />
        </>
      )}
      <circle cx={sk.head[0]} cy={sk.head[1]} r={9} style={{ fill: ghost ? "rgb(64 224 208 / 0.16)" : `url(#${gradientId})` }} />
    </g>
  );
}

function Equipment({ pattern, sk }: { pattern: DemoPattern; sk: Skeleton }) {
  const hand = sk.arms[0]?.hand;
  const bench = pattern.bench;
  return (
    <g>
      {pattern.props?.includes("banco") && bench && (
        <g style={{ fill: "var(--color-surface-4)" }}>
          <rect x={bench[0]} y={bench[1]} width={bench[2]} height={7} rx={3.5} />
          <rect x={bench[0] + 8} y={bench[1] + 7} width={5} height={GROUND_Y - bench[1] - 7} />
          <rect x={bench[0] + bench[2] - 13} y={bench[1] + 7} width={5} height={GROUND_Y - bench[1] - 7} />
        </g>
      )}
      {hand && pattern.props?.includes("barra") && (
        <g>
          <line x1={hand[0] - 26} y1={hand[1]} x2={hand[0] + 26} y2={hand[1]} style={{ stroke: "var(--color-muted)" }} strokeWidth={3.5} strokeLinecap="round" />
          <rect x={hand[0] - 30} y={hand[1] - 11} width={6} height={22} rx={2} style={{ fill: "var(--color-dim)" }} />
          <rect x={hand[0] + 24} y={hand[1] - 11} width={6} height={22} rx={2} style={{ fill: "var(--color-dim)" }} />
        </g>
      )}
      {hand && pattern.props?.includes("kettlebell") && (
        <g>
          <path d={`M ${hand[0] - 4} ${hand[1] + 3} Q ${hand[0]} ${hand[1] - 5} ${hand[0] + 4} ${hand[1] + 3}`} fill="none" style={{ stroke: "var(--color-muted)" }} strokeWidth={2.5} />
          <circle cx={hand[0]} cy={hand[1] + 10} r={7.5} style={{ fill: "var(--color-dim)" }} />
        </g>
      )}
      {hand && pattern.props?.includes("halter") && (
        <g>
          <rect x={hand[0] - 9} y={hand[1] - 3} width={18} height={6} rx={3} style={{ fill: "var(--color-muted)" }} />
          <rect x={hand[0] - 11} y={hand[1] - 6} width={4} height={12} rx={1.5} style={{ fill: "var(--color-dim)" }} />
          <rect x={hand[0] + 7} y={hand[1] - 6} width={4} height={12} rx={1.5} style={{ fill: "var(--color-dim)" }} />
        </g>
      )}
    </g>
  );
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

function useInView(ref: React.RefObject<Element | null>): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.1 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return inView;
}

export function ExerciseDemo({
  pattern: key,
  name,
  className,
  phase: fixedPhase,
}: {
  pattern: string;
  name: string;
  className?: string;
  /** Posição fixa no ciclo (0 a 1), sem animação — para pré-visualizações. */
  phase?: number;
}) {
  const pattern = DEMO_PATTERNS[key];
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState(0);
  const [paused, setPaused] = useState(false);
  const phaseRef = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const gradientId = `demo-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const animate = Boolean(pattern) && fixedPhase === undefined && !reduced && !paused && inView;

  useEffect(() => {
    if (!animate || !pattern) return;
    const period = pattern.period ?? 2600;
    let frame = 0;
    let last = 0;
    let origin: number | null = null;
    const tick = (now: number) => {
      origin ??= now - phaseRef.current * period;
      // ~30 quadros por segundo bastam para o movimento e poupam bateria.
      if (now - last >= 33) {
        last = now;
        const next = ((now - origin) % period) / period;
        phaseRef.current = next;
        setPhase(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate, pattern]);

  if (!pattern) return null;
  const showStatic = fixedPhase === undefined && reduced;
  const sk = buildSkeleton(poseAt(pattern, fixedPhase ?? (showStatic ? 0.5 : phase)));
  const ground = pattern.start.ground ?? GROUND_Y;

  return (
    <figure className={className}>
      <div ref={box} className="relative overflow-hidden rounded-2xl border border-line bg-[radial-gradient(120%_90%_at_50%_0%,rgb(16_185_129/0.10),transparent_70%)] bg-surface-2">
        <svg viewBox="0 0 200 200" className="mx-auto block aspect-square h-auto w-full max-w-[260px]" role="img" aria-label={`Demonstração animada de ${name}: ${pattern.cue}`}>
          <defs>
            {/* Coordenadas absolutas: com "objectBoundingBox", linhas retas na vertical ou na horizontal sumiriam. */}
            <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="40" y1="20" x2="160" y2="190">
              <stop offset="0" style={{ stopColor: "var(--color-emerald)" }} />
              <stop offset="1" style={{ stopColor: NEAR }} />
            </linearGradient>
          </defs>
          <line x1={10} y1={ground} x2={190} y2={ground} style={{ stroke: "var(--color-line-strong)" }} strokeWidth={2} strokeLinecap="round" />
          {showStatic && <Figure sk={buildSkeleton(pattern.start)} gradientId={gradientId} ghost />}
          <Equipment pattern={pattern} sk={sk} />
          <Figure sk={sk} gradientId={gradientId} />
        </svg>
        {fixedPhase === undefined && !reduced && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="absolute right-2 top-2 flex size-9 items-center justify-center rounded-full bg-black/45 text-muted transition-colors hover:text-fg"
            aria-label={paused ? "Continuar a demonstração" : "Pausar a demonstração"}
            aria-pressed={paused}
          >
            {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
          </button>
        )}
        {showStatic && <p className="absolute bottom-2 left-3 text-[10.5px] text-dim">Posição inicial (clara) e final</p>}
      </div>
      <figcaption className="mt-2 text-xs leading-relaxed text-muted">{pattern.cue}</figcaption>
    </figure>
  );
}
