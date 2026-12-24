"use client";

import type { ReactNode } from "react";
import { clearImportDraft } from "@/lib/client/import-draft";

/** Sair da conta apaga também o que ela deixou guardado só neste aparelho. */
export function LogoutForm({ action, className, children }: { action: () => Promise<void>; className?: string; children: ReactNode }) {
  return (
    <form action={action} onSubmit={() => clearImportDraft()} className={className}>
      {children}
    </form>
  );
}
