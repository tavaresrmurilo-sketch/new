"use client";

import { Check, Copy, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Segmented } from "@/components/ui/field";
import { APP_NAME } from "@/lib/brand";
import { createShareLink } from "../actions";

/** Cria o link do profissional e mostra o endereço uma única vez (só o hash fica guardado). */
export function ShareLinkCreator({ disabled }: { disabled: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Link copiado.");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  }

  async function share() {
    if (!url) return;
    try {
      await navigator.share({ title: `Fichas de treino — ${APP_NAME}`, text: "Acesso às minhas fichas de treino:", url });
    } catch {
      // compartilhamento cancelado
    }
  }

  if (url) {
    return (
      <div className="rounded-2xl border border-accent/40 bg-accent-soft p-4">
        <p className="text-sm font-semibold text-fg">Link pronto</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">Ele aparece só agora. Envie ao profissional por um canal privado: quem tiver o link pode editar suas fichas até a validade.</p>
        <input
          readOnly
          value={url}
          aria-label="Link do profissional"
          onFocus={(e) => e.currentTarget.select()}
          className="mt-3 h-11 w-full rounded-xl border border-line-strong bg-surface px-3 font-mono text-base text-fg focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={copy}>
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copiado" : "Copiar link"}
          </Button>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <Button size="sm" variant="secondary" onClick={share}>
              <Share2 className="size-3.5" /> Compartilhar
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setUrl(null)}>
            Concluir
          </Button>
        </div>
      </div>
    );
  }

  return (
    <ActionForm
      action={createShareLink}
      resetOnSuccess
      className="space-y-4"
      onSuccess={(result) => {
        const token = result.ok ? (result.data as { token?: string } | undefined)?.token : undefined;
        if (token) setUrl(`${window.location.origin}/instrutor/${token}`);
      }}
    >
      <Field label="Para quem é o link" htmlFor="share-label" hint="Aparece nas fichas quando o profissional fizer alterações.">
        <Input id="share-label" name="label" required minLength={2} maxLength={60} placeholder="Ex.: Personal Ana" disabled={disabled} />
      </Field>
      <Field label="Validade">
        <Segmented
          name="days"
          defaultValue="30"
          options={[
            { value: "7", label: "7 dias" },
            { value: "30", label: "30 dias" },
            { value: "90", label: "90 dias" },
          ]}
        />
      </Field>
      <SubmitButton variant="secondary" disabled={disabled}>
        Gerar link
      </SubmitButton>
    </ActionForm>
  );
}
