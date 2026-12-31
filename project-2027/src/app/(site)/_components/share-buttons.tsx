"use client";

import { Check, Link2, Share2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";

const TEXT = `${APP_NAME}: treinos, alimentação, hidratação, sono e hábitos organizados num app gratuito. Sua melhor versão começa hoje.`;

const noSubscribe = () => () => {};

/** Link compartilhado com a origem marcada (?utm_source=...), para o painel saber de onde vieram as visitas. */
function sharedUrl(base: string, source: string): string {
  return `${base}/?utm_source=${source}`;
}

/**
 * Compartilhar a página inicial: WhatsApp, Telegram, X, Facebook, copiar o link e, no celular,
 * a folha de compartilhamento do próprio sistema. Só links (nenhum script de rede social).
 */
export function ShareButtons({ baseUrl, className }: { baseUrl: string; className?: string }) {
  // Folha de compartilhamento do sistema: só existe no navegador (no servidor, fica escondida).
  const canShare = useSyncExternalStore(noSubscribe, () => typeof navigator.share === "function", () => false);
  const [copied, setCopied] = useState(false);

  const links = [
    { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${TEXT} ${sharedUrl(baseUrl, "whatsapp")}`)}` },
    { label: "Telegram", href: `https://t.me/share/url?url=${encodeURIComponent(sharedUrl(baseUrl, "telegram"))}&text=${encodeURIComponent(TEXT)}` },
    { label: "X", href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(TEXT)}&url=${encodeURIComponent(sharedUrl(baseUrl, "x"))}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(sharedUrl(baseUrl, "facebook"))}` },
  ];

  async function copy() {
    try {
      await navigator.clipboard.writeText(sharedUrl(baseUrl, "link"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: APP_NAME, text: TEXT, url: sharedUrl(baseUrl, "compartilhar") });
    } catch {
      // Cancelado pela pessoa: nada a fazer.
    }
  }

  const pill = "inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-fg transition-colors hover:border-line-strong hover:bg-surface-2";
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {canShare && (
        <button type="button" onClick={nativeShare} className={pill}>
          <Share2 className="size-4 text-go" aria-hidden />
          Compartilhar
        </button>
      )}
      {links.map((link) => (
        <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer" className={pill} aria-label={`Compartilhar no ${link.label} (abre em nova aba)`}>
          {link.label}
        </a>
      ))}
      <button type="button" onClick={copy} className={pill} aria-live="polite">
        {copied ? <Check className="size-4 text-ok" aria-hidden /> : <Link2 className="size-4 text-accent" aria-hidden />}
        {copied ? "Link copiado" : "Copiar link"}
      </button>
    </div>
  );
}
