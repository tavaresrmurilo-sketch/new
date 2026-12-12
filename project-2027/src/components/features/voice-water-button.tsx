"use client";

import { Mic } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { registerWater } from "@/lib/client/water-queue";
import { cn } from "@/lib/cn";
import { parseVoiceWater, type WaterContainer } from "@/lib/hydration";

type Recognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

const noSubscribe = () => () => {};

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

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
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast.error("Sem permissão para usar o microfone.");
      else if (e.error === "no-speech") toast.error("Não ouvi nada. Tente de novo.");
      else if (e.error !== "aborted") toast.error("O reconhecimento de voz não está disponível agora.");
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
