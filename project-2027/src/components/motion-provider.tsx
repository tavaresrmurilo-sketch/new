"use client";

import { LazyMotion, MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

const importFeatures = () => import("./motion-features").then((mod) => mod.default);

/** Sem internet o download dos recursos falha: espera a conexão voltar em vez de quebrar a tela. */
const loadFeatures = () =>
  importFeatures().catch(
    () =>
      new Promise<Awaited<ReturnType<typeof importFeatures>>>((resolve) => {
        const retry = () => importFeatures().then(resolve, () => window.addEventListener("online", retry, { once: true }));
        window.addEventListener("online", retry, { once: true });
      }),
  );

/**
 * Animações do app: o núcleo leve (componentes `m.*`) vai no pacote inicial e os recursos de
 * animação (incluindo arrastar a folha inferior) chegam logo depois, sem atrasar a abertura.
 * `reducedMotion="user"` segue a preferência "reduzir movimento" do sistema em todas as telas.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
