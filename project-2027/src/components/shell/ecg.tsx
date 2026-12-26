import { ECG_BLUE, ECG_BOX, ECG_GREEN, ECG_STROKE } from "@/lib/brand";
import { cn } from "@/lib/cn";

/**
 * Eletrocardiograma duplo do canto superior direito: os traços azul e verde da marca, juntos. Enfeite:
 * desenha-se uma vez ao abrir (parado com "reduzir movimento"), não é lido por leitores de tela nem recebe
 * toques.
 */
export function DoubleEcg({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${ECG_BOX.width} ${ECG_BOX.height}`} className={cn("pointer-events-none u-w-408 u-h-54 shrink-0", className)} fill="none" strokeWidth={ECG_STROKE} aria-hidden data-ecg>
      <path className="ecg-line" d={ECG_BLUE} pathLength={1} stroke="var(--mark-heart)" />
      <path className="ecg-line" d={ECG_GREEN} pathLength={1} stroke="var(--mark-line)" />
    </svg>
  );
}
