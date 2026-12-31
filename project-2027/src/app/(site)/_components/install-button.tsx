"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/**
 * Botão "Instalar agora" do próprio navegador (Chrome e Edge no Android e no computador). Só
 * aparece quando o navegador oferece a instalação; no iPhone, valem os passos ao lado.
 */
export function InstallButton() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) {
    return (
      <p role="status" className="text-sm font-semibold text-ok">
        App instalado. Abra o {APP_NAME} pela tela inicial.
      </p>
    );
  }
  if (!prompt) return null;
  return (
    <Button
      size="lg"
      onClick={async () => {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        setPrompt(null);
        if (choice.outcome === "accepted") setInstalled(true);
      }}
    >
      <Download className="size-5" aria-hidden />
      Instalar agora
    </Button>
  );
}
