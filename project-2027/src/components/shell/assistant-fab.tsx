"use client";

import { m } from "framer-motion";
import { MessageCircle } from "lucide-react";
import { usePathname } from "next/navigation";
import Link from "@/components/ui/link";

export function AssistantFab() {
  const pathname = usePathname();
  // Fica fora das telas com barra de controle no rodapé (treino ao vivo, importação e modo de preparo) e da tela
  // Hoje, onde o assistente é uma das ações rápidas e nada flutua sobre a rotina.
  if (/^\/(hoje$|assistente|treino\/(sessao|importar))/.test(pathname) || /^\/nutricao\/receitas\/[^/]+\/cozinhar/.test(pathname)) return null;
  return (
    <m.div
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 400, damping: 28, delay: 0.2 }}
      className="fixed bottom-[calc(var(--nav-h)+12px+env(safe-area-inset-bottom))] right-3 z-30 lg:bottom-8 lg:right-8"
    >
      <Link
        href="/assistente"
        aria-label="Abrir assistente"
        className="flex size-14 items-center justify-center rounded-full border border-accent-line bg-accent-soft text-accent shadow-float transition-transform active:scale-95"
      >
        <MessageCircle className="size-6" strokeWidth={2.2} />
      </Link>
    </m.div>
  );
}
