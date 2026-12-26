import type { ComponentProps, ComponentType, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Ícones próprios do PROJECT 2027: em contorno, com pontas retas e cantos arredondados, na cor do texto.
 * Os desenhos usam a unidade da tela (`--u`, ver globals.css): no quadro original, cada um mede `box`.
 * Os outros ícones do app são da biblioteca lucide, no mesmo estilo.
 */
export type SymbolProps = Omit<ComponentProps<"svg">, "viewBox" | "children">;
/** Qualquer ícone do app: os desta página ou os da biblioteca. */
export type AppIcon = ComponentType<SymbolProps>;

function Frame({ box, weight, className, children, ...props }: SymbolProps & { box: number; weight: number; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${box} ${box}`} fill="none" stroke="currentColor" strokeWidth={weight} strokeLinejoin="round" className={cn("size-6 shrink-0", className)} aria-hidden {...props}>
      {children}
    </svg>
  );
}

/** Água. */
export function DropIcon(props: SymbolProps) {
  return (
    <Frame box={72} weight={7.6} {...props}>
      <path d="M36 6.5C31.4 16.1 13.6 32.1 13.6 44C13.6 56.2 23.6 65.6 36 65.6C48.5 65.6 58.5 56.2 58.5 44C58.5 32.1 40.7 16.1 36 6.5Z" />
    </Frame>
  );
}

/** Alimentação. */
export function AppleIcon(props: SymbolProps) {
  return (
    <Frame box={90} weight={7.2} {...props}>
      <path d="M45.5 32.1C39.5 28.9 35.5 28.1 30.5 28.1C19.5 28.1 12.3 37.5 12.3 50.5C12.3 67.5 23 80.5 35.5 80.5C40 80.5 42.5 78 46.1 78C49.7 78 52 80.5 56.5 80.5C69 80.5 77.9 67.5 77.9 50.5C77.9 37.5 71 28.1 60.5 28.1C55.5 28.1 51.5 28.9 45.5 32.1Z" />
      <path d="M34.1 8.1C40.5 13.5 44.9 21 45.5 31.5" strokeWidth={6} />
      <path d="M65.3 5.9C53.5 5.1 44.1 13.5 46.9 23.1C58 24.1 64.9 16.9 65.3 5.9Z" fill="currentColor" stroke="none" />
    </Frame>
  );
}

/** Treino. */
export function DumbbellIcon(props: SymbolProps) {
  return (
    <Frame box={72} weight={4.7} {...props}>
      <rect x="14.1" y="19.4" width="10.6" height="33.3" rx="5.3" />
      <rect x="46.6" y="19.4" width="10.6" height="33.3" rx="5.3" />
      <path d="M14 28.8H9.6A4.7 4.7 0 0 0 5 33.5V40.2A4.7 4.7 0 0 0 9.6 44.9H14M57.3 28.8H62.3A4.7 4.7 0 0 1 67 33.5V40.2A4.7 4.7 0 0 1 62.3 44.9H57.3M24.8 36H46.6" />
    </Frame>
  );
}

/** Estudos e leitura. */
export function BookIcon(props: SymbolProps) {
  return (
    <Frame box={60} weight={5} {...props}>
      <path d="M30.4 19.2C25.8 14.6 19.3 13 10.9 13A3.8 3.8 0 0 0 7.1 16.8V36.6A3.6 3.6 0 0 0 10.8 40.2C19.3 40.5 25.8 42.2 30.4 47C35 42.2 41.5 40.5 49.2 40.2A3.6 3.6 0 0 0 52.8 36.6V16.8A3.8 3.8 0 0 0 49 13C41.5 13 35 14.6 30.4 19.2V46.6" />
    </Frame>
  );
}

/** Compromissos. */
export function CalendarIcon(props: SymbolProps) {
  return (
    <Frame box={60} weight={5} {...props}>
      <rect x="7.5" y="15.3" width="45" height="35.7" rx="7" />
      <path d="M7.5 27.9H52.5M20.2 7V20.8M40.3 7V20.8" strokeWidth={4.6} />
    </Frame>
  );
}

/* ------------------------------ Setas e sinal de mais ------------------------------ */

/** Seta que leva a outra tela ("Ver registros →"). */
export function ArrowIcon(props: SymbolProps) {
  return (
    <Frame box={38} weight={4.4} strokeLinejoin="miter" {...props}>
      <path d="M1.5 19H33.1M18.7 4.6L33.5 19L18.7 33.4" />
    </Frame>
  );
}

/** Abre e fecha um cartão: para baixo quando fechado. */
export function ChevronIcon(props: SymbolProps) {
  return (
    <Frame box={44} weight={5.2} strokeLinecap="round" {...props}>
      <path d="M5.2 13.6L22 30.3L38.8 13.6" />
    </Frame>
  );
}

/** Registrar, acrescentar. */
export function PlusIcon(props: SymbolProps) {
  return (
    <Frame box={30} weight={4.3} {...props}>
      <path d="M2.6 14.9H27.4M15.1 2.5V27.5" />
    </Frame>
  );
}

/* ------------------- Barra de navegação: os mesmos desenhos, mais leves ------------------- */

export function NavHomeIcon(props: SymbolProps) {
  return (
    <Frame box={64} weight={5.9} {...props}>
      <path d="M31.4 12.2L12.8 25.2A7 7 0 0 0 9.8 31V47.4A5 5 0 0 0 14.8 52.4H49.2A5 5 0 0 0 54.2 47.4V31A7 7 0 0 0 51.2 25.2Z" />
    </Frame>
  );
}

export function NavCalendarIcon(props: SymbolProps) {
  return (
    <Frame box={64} weight={4.6} {...props}>
      <rect x="10.4" y="16" width="43.2" height="38.2" rx="6.6" />
      <path d="M10.4 28.6H53.6M21.8 9.4V21.8M42.1 9.4V21.8" strokeWidth={4.2} />
    </Frame>
  );
}

export function NavDumbbellIcon(props: SymbolProps) {
  return (
    <Frame box={64} weight={4.3} {...props}>
      <rect x="10.9" y="15.4" width="10" height="33.3" rx="5" />
      <rect x="42.7" y="15.4" width="10" height="33.3" rx="5" />
      <path d="M10.9 23.8H7.4A4.6 4.6 0 0 0 2.8 28.4V35.4A4.6 4.6 0 0 0 7.4 40H10.9M52.7 23.8H56.7A4.6 4.6 0 0 1 61.2 28.4V35.4A4.6 4.6 0 0 1 56.7 40H52.7M20.9 32H42.7" />
    </Frame>
  );
}

export function NavAppleIcon(props: SymbolProps) {
  return (
    <Frame box={64} weight={4.4} {...props}>
      <path d="M31.9 24.6C28.3 22.4 25.1 21.4 22.7 21.4C15.5 21.4 10.7 28 10.7 36C10.7 46.8 17.9 54.6 24.9 54.6C27.9 54.6 29.1 52.6 31.5 52.6C33.9 52.6 35.3 54.6 38.3 54.6C45.3 54.6 53.4 46.8 53.4 36C53.4 28 48.3 20.6 41.1 20.6C38.7 20.6 35.5 22.4 31.9 24.6Z" />
      <path d="M31.9 24.4C31.7 17.4 34.7 11.6 39.9 9.6M32.1 18.4C31.3 15.8 29.3 13.4 26.9 11.8" strokeWidth={4} strokeLinecap="round" />
    </Frame>
  );
}

export function NavMoreIcon(props: SymbolProps) {
  return (
    <Frame box={64} weight={0} {...props}>
      <g fill="currentColor" stroke="none">
        <circle cx="14" cy="33.3" r="6.7" />
        <circle cx="32" cy="33.3" r="6.7" />
        <circle cx="50" cy="33.3" r="6.7" />
      </g>
    </Frame>
  );
}
