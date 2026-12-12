"use client";

/**
 * Reconhecimento de fala do próprio navegador (Web Speech API): Chrome no Android e no
 * computador, Safari recente no iPhone. O navegador devolve só o texto; o app não grava áudio.
 */

export type RecognitionAlternative = { transcript: string };
export type RecognitionResult = ArrayLike<RecognitionAlternative> & { isFinal?: boolean };

export type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous?: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onresult: ((e: { resultIndex?: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export type RecognitionCtor = new () => Recognition;

export const noSubscribe = () => () => {};

export function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Mensagem amigável para os erros do reconhecimento (null quando não há o que avisar). */
export function speechErrorMessage(error: string): string | null {
  if (error === "not-allowed" || error === "service-not-allowed") return "Sem permissão para usar o microfone.";
  if (error === "no-speech") return "Não ouvi nada. Tente de novo.";
  if (error === "network") return "O reconhecimento de voz precisa de internet.";
  if (error === "aborted") return null;
  return "O reconhecimento de voz não está disponível agora.";
}
