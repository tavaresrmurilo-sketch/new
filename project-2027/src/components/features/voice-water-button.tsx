"use client";

import { Mic } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { noSubscribe, recognitionCtor, speechErrorMessage, type Recognition } from "@/lib/client/speech";
import { registerWater } from "@/lib/client/water-queue";
import { cn } from "@/lib/cn";
import { parseVoiceWater, type WaterContainer } from "@/lib/hydration";

/**
 * Registro de água por voz ("um copo", "300 ml", "meio litro"), quando o navegador oferece
 * reconhecimento de fala (Chrome no Android, Safari recente). Sem suporte, o botão não aparece.
 */
export function VoiceWaterButton({ containers, onAdded, className }: { containers: WaterContainer[]; onAdded?: (ml: number) => void; className?: string }) {
  const supported = useSyncExternalStore(noSubscribe, () => recognitionCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);

  useEffect(() => () => rec.current?.stop(), []);

  if (!supported) return null;

  function listen() {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    if (listening) {
      rec.current?.stop();
      return;
    }
    const r = new Ctor();
    r.lang = "pt-BR";
    r.interimResults = false;
    r.maxAlternatives = 3;
    r.onresult = async (e) => {
      const alternatives = Array.from(e.results[0] ?? []).map((a) => a.transcript);
      const ml = alternatives.map((t) => parseVoiceWater(t, containers)).find((v): v is number => v !== null);
      if (!ml) {
        toast.error(`Não entendi “${alternatives[0] ?? ""}”. Diga, por exemplo, “um copo” ou “300 ml”.`);
        return;
      }
      onAdded?.(ml);
      const result = await registerWater(ml);
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    };
    r.onerror = (e) => {
      const message = speechErrorMessage(e.error);
      if (message) toast.error(message);
    };
    r.onend = () => setListening(false);
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }

  return (
    <button
      type="button"
      onClick={listen}
      aria-pressed={listening}
      aria-label={listening ? "Ouvindo… toque para parar" : "Registrar água por voz"}
      className={cn(
        "flex h-11 items-center justify-center gap-1.5 rounded-2xl border text-sm font-semibold transition-colors",
        listening ? "border-accent bg-accent text-white" : "border-line bg-surface-2 text-fg hover:border-accent-line hover:bg-accent-soft",
        className,
      )}
    >
      <Mic className={cn("size-4", listening && "motion-safe:animate-pulse")} /> {listening ? "Ouvindo…" : "Voz"}
    </button>
  );
}
