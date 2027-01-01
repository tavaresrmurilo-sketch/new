import type { ReactNode } from "react";
import { preload } from "react-dom";
import { cn } from "@/lib/cn";

/**
 * Botão que leva à tela do Google: entrar, vincular a conta ou conectar a agenda. Segue as regras de marca do
 * Google, exigidas na verificação do app: o "G" oficial em cores, o fundo e o contorno de cada tema e a letra
 * Google Sans, com as medidas do botão oficial ampliadas por igual (.google-button em globals.css). É o único
 * lugar do app com outra letra. Detalhes em docs/verificacao-do-google.md.
 */
export function GoogleButton({ href, children, wide = false, className }: { href: string; children: ReactNode; wide?: boolean; className?: string }) {
  // Nas telas de entrada o botão é a primeira coisa que aparece: a letra vem junto com a página.
  if (wide) preload("/fonts/google-sans-6.0.2-500-botao.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <a href={href} className={cn("google-button", wide && "google-button-wide", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ícone fixo e pequeno: não passa pelo otimizador */}
      <img src="/icons/google-g.webp" width={20} height={20} alt="" />
      {children}
    </a>
  );
}
