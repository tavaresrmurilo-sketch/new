"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { suggestEmail } from "@/lib/email-typo";

export type Doubt = { typed: string; suggestion: string };

/** Pergunta se o endereço tem um erro de digitação (gmail.con). Quem confirma segue com o que escreveu. */
export function EmailDoubt({ typed, suggestion, onChoose }: Doubt & { onChoose: (email: string) => void }) {
  return (
    <div role="alert" className="space-y-3 rounded-2xl border border-line bg-warn-soft px-4 py-3.5">
      <p className="text-sm leading-relaxed text-fg">
        Confira o e-mail. Você quis dizer <strong className="break-all">{suggestion}</strong>?
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onChoose(suggestion)}>
          Sim, corrigir
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onChoose(typed)}>
          Não, está certo
        </Button>
      </div>
    </div>
  );
}

/** E-mail do responsável: o pedido de autorização vai para ele, então um erro aqui se avisa na hora. */
export function GuardianEmailField({ label, hint }: { label: string; hint?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const confirmed = useRef("");
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  return (
    <div className="space-y-3">
      <Field label={label} htmlFor="guardianEmail" hint={hint}>
        <Input
          ref={input}
          id="guardianEmail"
          name="guardianEmail"
          type="email"
          inputMode="email"
          autoComplete="off"
          required
          onChange={() => setDoubt(null)}
          onBlur={(e) => {
            const typed = e.target.value.trim();
            const suggestion = typed === confirmed.current ? null : suggestEmail(typed);
            setDoubt(suggestion ? { typed, suggestion } : null);
          }}
        />
      </Field>
      {doubt && (
        <EmailDoubt
          {...doubt}
          onChoose={(value) => {
            if (input.current) input.current.value = value;
            confirmed.current = value;
            setDoubt(null);
          }}
        />
      )}
    </div>
  );
}
