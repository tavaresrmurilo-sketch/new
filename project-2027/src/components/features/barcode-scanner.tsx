"use client";

import { Camera, CameraOff, ScanLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { isOutdated, OUTDATED_SENTENCE } from "@/lib/client/notices";
import { cn } from "@/lib/cn";

type Detector = { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> };
type DetectorCtor = new (options: { formats: string[] }) => Detector;

const isProductCode = (v: string) => /^\d{8,14}$/.test(v);

/**
 * Leitor de código de barras pela câmera. Usa o detector nativo do navegador quando existe
 * (Chrome e Edge no Android) e, nos demais (Safari no iPhone), a biblioteca ZXing, carregada só
 * quando a câmera é aberta. Nada é gravado: o vídeo fica no aparelho e só o número lido sai daqui.
 */
export function BarcodeScanner({ onDetected }: { onDetected: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<() => void>(() => {});
  const [state, setState] = useState<"idle" | "starting" | "scanning">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => stopRef.current(), []);

  function finish(code: string) {
    stopRef.current();
    stopRef.current = () => {};
    setState("idle");
    navigator.vibrate?.(80);
    onDetected(code);
  }

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Este navegador não permite usar a câmera aqui. Digite o código abaixo.");
      return;
    }
    const el = video.current;
    if (!el) return;
    setState("starting");
    try {
      const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      if (Native) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        el.srcObject = stream;
        await el.play();
        const detector = new Native({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
        let stopped = false;
        stopRef.current = () => {
          stopped = true;
          stream.getTracks().forEach((t) => t.stop());
          el.srcObject = null;
        };
        setState("scanning");
        const loop = async () => {
          if (stopped) return;
          try {
            const found = (await detector.detect(el)).find((c) => isProductCode(c.rawValue));
            if (found) return finish(found.rawValue);
          } catch {
            /* quadro ainda sem imagem */
          }
          setTimeout(loop, 250);
        };
        void loop();
      } else {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: "environment" } }, audio: false }, el, (result) => {
          const text = result?.getText();
          if (text && isProductCode(text)) finish(text);
        });
        stopRef.current = () => controls.stop();
        setState("scanning");
      }
    } catch (err) {
      stopRef.current();
      setState("idle");
      const name = err instanceof DOMException ? err.name : "";
      setError(
        isOutdated(err)
          ? OUTDATED_SENTENCE
          : name === "NotAllowedError"
            ? "Sem permissão para usar a câmera. Libere o acesso nas configurações do navegador ou digite o código."
            : name === "NotFoundError"
              ? "Nenhuma câmera encontrada neste aparelho. Digite o código abaixo."
              : "Não foi possível abrir a câmera. Digite o código abaixo.",
      );
    }
  }

  function stop() {
    stopRef.current();
    stopRef.current = () => {};
    setState("idle");
  }

  return (
    <div>
      <div className={cn("relative overflow-hidden rounded-2xl border border-line bg-black", state === "idle" ? "hidden" : "block")}>
        <video ref={video} className="aspect-[4/3] w-full object-cover" playsInline muted aria-label="Imagem da câmera para ler o código de barras" />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-accent-bright/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" aria-hidden>
          <ScanLine className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-accent motion-safe:animate-pulse" />
        </div>
        <button type="button" onClick={stop} className={buttonClasses("secondary", "sm", "absolute bottom-3 right-3")}>
          <CameraOff className="size-3.5" /> Fechar câmera
        </button>
      </div>
      {state === "idle" && (
        <button type="button" onClick={start} className={buttonClasses("soft", "lg", "w-full")}>
          <Camera className="size-4" /> Ler com a câmera
        </button>
      )}
      {state === "starting" && <p className="mt-2 text-center text-xs text-muted">Abrindo a câmera…</p>}
      {state === "scanning" && <p className="mt-2 text-center text-xs text-muted">Aponte para o código de barras da embalagem.</p>}
      {error && (
        <p role="alert" className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">
          {error}
        </p>
      )}
    </div>
  );
}
