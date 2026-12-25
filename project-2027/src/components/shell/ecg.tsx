import { ECG_BLUE, ECG_BOX, ECG_GREEN } from "@/lib/brand";
import { cn } from "@/lib/cn";

/**
 * Eletrocardiograma duplo do canto superior direito: um traço azul e um verde, como o coração e o pulso
 * da marca. Enfeite: desenha-se uma vez ao abrir (parado com "reduzir movimento") e não é lido por
 * leitores de tela nem recebe toques.
 */
export function DoubleEcg({ className, id = "ecg" }: { className?: string; id?: string }) {
  return (
    <svg viewBox={`0 0 ${ECG_BOX.width} ${ECG_BOX.height}`} className={cn("pointer-events-none h-10 w-[115px] shrink-0", className)} fill="none" aria-hidden data-ecg>
      <defs>
        {/* Surge do fundo pela esquerda e segue até a borda direita. */}
        <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.28" stopColor="#fff" />
        </linearGradient>
        <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width={ECG_BOX.width} height={ECG_BOX.height}>
          <rect width={ECG_BOX.width} height={ECG_BOX.height} fill={`url(#${id}-fade)`} />
        </mask>
      </defs>
      <g mask={`url(#${id}-mask)`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path className="ecg-line" d={ECG_BLUE} pathLength={1} stroke="var(--color-accent)" />
        <path className="ecg-line" d={ECG_GREEN} pathLength={1} stroke="var(--color-leaf)" />
      </g>
    </svg>
  );
}
