"use client";

import { AnimatePresence, motion } from "framer-motion";
import { WifiOff } from "lucide-react";
import { useOffline } from "next/offline";

export function OfflineBanner() {
  const offline = useOffline();
  return (
    <AnimatePresence>
      {offline && (
        <motion.div
          role="status"
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="safe-top fixed inset-x-0 top-0 z-[60] flex justify-center"
        >
          <div className="mt-2 flex items-center gap-2 rounded-full border border-warn/30 bg-surface-2/95 px-4 py-2 text-xs font-medium text-warn backdrop-blur">
            <WifiOff className="size-3.5" aria-hidden />
            Sem conexão. As ações serão reenviadas quando a internet voltar.
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
