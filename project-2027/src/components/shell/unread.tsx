"use client";

import { Suspense, use, type ReactNode } from "react";

function Count({ unread, children }: { unread: Promise<number>; children: (n: number) => ReactNode }) {
  const n = use(unread);
  return n > 0 ? children(n) : null;
}

/** O que mostra as notificações não lidas. O número vem do banco e chega depois da moldura, sem segurar a tela. */
export function Unread({ unread, children }: { unread: Promise<number>; children: (n: number) => ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Count unread={unread}>{children}</Count>
    </Suspense>
  );
}
