"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Check, Trophy } from "lucide-react";

/** Abertura do resumo: confirmação animada (sem animação com "reduzir movimento"). */
export function SummaryHero({ planName, records }: { planName: string; records: number }) {
  const reduce = useReducedMotion();
  return (
    <section className="relative overflow-hidden rounded-card border border-accent-line bg-[linear-gradient(140deg,rgb(8_128_138/0.22),rgb(10_132_102/0.08)_60%,transparent)] px-5 pb-6 pt-7 text-center sm:px-8">
      <motion.span
        initial={reduce ? false : { scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="mx-auto flex size-16 items-center justify-center rounded-full bg-accent text-white shadow-[0_12px_40px_-12px_rgb(8_128_138/0.9)]"
        aria-hidden
      >
        <Check className="size-8" strokeWidth={3} />
      </motion.span>
      <motion.p
        initial={reduce ? false : { y: 8, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.12, duration: 0.4 }}
        className="label-caps mt-4 text-accent-bright"
      >
        Treino concluído
      </motion.p>
      <motion.h1
        initial={reduce ? false : { y: 8, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.18, duration: 0.4 }}
        className="num mt-1 text-[32px] font-bold uppercase leading-[1.02] text-fg sm:text-[40px]"
      >
        {planName}
      </motion.h1>
      {records > 0 && (
        <motion.p
          initial={reduce ? false : { scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.3, type: "spring", stiffness: 220, damping: 16 }}
          className="mx-auto mt-3 inline-flex items-center gap-1.5 rounded-full bg-warn/15 px-3 py-1 text-sm font-semibold text-warn"
        >
          <Trophy className="size-4" aria-hidden /> {records === 1 ? "Novo recorde pessoal!" : `${records} recordes pessoais!`}
        </motion.p>
      )}
    </section>
  );
}
