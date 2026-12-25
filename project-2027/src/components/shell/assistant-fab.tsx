"use client";

import { m } from "framer-motion";
import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function AssistantFab() {
  const pathname = usePathname();
  // Telas com barra de controle no rodapé (treino ao vivo, importação e modo de preparo) não ganham o botão flutuante.
  if (/^\/(assistente|treino\/(sessao|importar))/.test(pathname) || /^\/nutricao\/receitas\/[^/]+\/cozinhar/.test(pathname)) return null;
  return (
    <m.div
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 400, damping: 28, delay: 0.2 }}
      className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] right-4 z-30 lg:bottom-8 lg:right-8"
    >
      <Link
        href="/assistente"
        aria-label="Abrir assistente"
        className="flex size-14 items-center justify-center rounded-full bg-accent bg-brand text-white shadow-[0_12px_28px_-8px_rgb(15_91_208/0.65)] ring-1 ring-white/20 transition-transform active:scale-95"
      >
        <MessageCircle className="size-6" strokeWidth={2.2} />
      </Link>
    </m.div>
  );
}
