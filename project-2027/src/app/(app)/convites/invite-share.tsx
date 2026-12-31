"use client";

import { Check, Copy, Link2, Send, Share2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { buttonClasses } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { inviteMessage } from "@/lib/referral-rules";

const noSubscribe = () => () => {};

/** Botões do convite: WhatsApp com a mensagem pronta, Telegram, copiar o link ou o código e a folha do sistema. */
export function InviteShare({ link, code }: { link: string; code: string }) {
  const canShare = useSyncExternalStore(noSubscribe, () => typeof navigator.share === "function", () => false);
  const [copied, setCopied] = useState<"link" | "codigo" | null>(null);
  const message = inviteMessage(link);

  async function copy(text: string, what: "link" | "codigo") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 2500);
    } catch {
      setCopied(null);
    }
  }

  const button = buttonClasses("outline", "md", "h-12 min-w-0 px-2 max-[350px]:gap-1.5 max-[350px]:text-base");
  return (
    <div className="space-y-3">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClasses("primary", "lg", "w-full px-3")}
        aria-label="Convidar pelo WhatsApp (abre em nova aba)"
      >
        <Send className="size-5" aria-hidden />
        Convidar pelo WhatsApp
      </a>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => copy(link, "link")} className={button} aria-live="polite">
          {copied === "link" ? <Check className="size-4 text-ok" aria-hidden /> : <Link2 className="size-4 text-accent" aria-hidden />}
          {copied === "link" ? "Link copiado" : "Copiar link"}
        </button>
        <button type="button" onClick={() => copy(code, "codigo")} className={button} aria-live="polite">
          {copied === "codigo" ? <Check className="size-4 text-ok" aria-hidden /> : <Copy className="size-4 text-accent" aria-hidden />}
          {copied === "codigo" ? "Código copiado" : "Copiar código"}
        </button>
        <a
          href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`Estou usando o ${APP_NAME} para organizar treinos, alimentação e hábitos. É grátis!`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={button}
          aria-label="Convidar pelo Telegram (abre em nova aba)"
        >
          Telegram
        </a>
        {canShare ? (
          <button
            type="button"
            onClick={() => navigator.share({ title: APP_NAME, text: message, url: link }).catch(() => {})}
            className={button}
          >
            <Share2 className="size-4 text-go" aria-hidden />
            Outros apps
          </button>
        ) : (
          <a
            href={`mailto:?subject=${encodeURIComponent(`Convite para o ${APP_NAME}`)}&body=${encodeURIComponent(message)}`}
            className={button}
          >
            E-mail
          </a>
        )}
      </div>
    </div>
  );
}
