"use client";

import { LazyMotion, MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

const loadFeatures = () => import("./motion-features").then((mod) => mod.default);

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
