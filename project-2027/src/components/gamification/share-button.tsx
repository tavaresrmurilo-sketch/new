"use client";

import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { buttonClasses } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";

/** Compartilhar é opcional e só envia o texto mostrado (sem dados de saúde detalhados). */
export function ShareButton({ text }: { text: string }) {
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: APP_NAME, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success("Texto copiado. Cole onde quiser compartilhar.");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      toast.error("Não foi possível compartilhar agora.");
    }
  }
  return (
    <button type="button" onClick={share} className={buttonClasses("secondary", "sm")}>
      <Share2 className="size-3.5" /> Compartilhar
    </button>
  );
}
