"use client";

import { Star } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { SUPPORT_AREAS, SUPPORT_KINDS, SUPPORT_LIMITS, type SupportKind } from "@/lib/support-options";
import { createSupportTicket, replySupportTicket, saveAppRating } from "../actions";

export function TicketForm({ defaultKind = "duvida", defaultSubject = "", defaultArea = "" }: { defaultKind?: SupportKind; defaultSubject?: string; defaultArea?: string }) {
  return (
    <ActionForm action={createSupportTicket} className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-fg">Tipo</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(SUPPORT_KINDS) as SupportKind[]).map((k) => (
            <label key={k} className="cursor-pointer">
              <input type="radio" name="kind" value={k} defaultChecked={k === defaultKind} className="peer sr-only" />
              <span className="flex h-full flex-col rounded-2xl border border-line bg-surface-2 px-3 py-2.5 transition-colors peer-checked:border-accent-line peer-checked:bg-accent-soft peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                <span className="text-sm font-semibold text-fg">{SUPPORT_KINDS[k].label}</span>
                <span className="mt-0.5 text-xs leading-snug text-muted">{SUPPORT_KINDS[k].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Assunto" htmlFor="sp-subject">
        <Input id="sp-subject" name="subject" required minLength={3} maxLength={SUPPORT_LIMITS.subjectMax} defaultValue={defaultSubject} placeholder="Ex.: Não consigo importar a foto da ficha" />
      </Field>
      <Field label="Onde aconteceu (opcional)" htmlFor="sp-area">
        <Select id="sp-area" name="area" defaultValue={defaultArea}>
          <option value="">Escolha uma área</option>
          {Object.entries(SUPPORT_AREAS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Mensagem" htmlFor="sp-body" hint="Conte o que você tentou fazer e o que aconteceu. Não é preciso informar dados de saúde.">
        <Textarea id="sp-body" name="body" rows={6} required minLength={SUPPORT_LIMITS.bodyMin} maxLength={SUPPORT_LIMITS.bodyMax} />
      </Field>
      <Checkbox id="sp-device" name="includeDevice" defaultChecked label="Incluir o tipo de aparelho e de navegador (ex.: iPhone · Safari) para ajudar a resolver problemas." />
      <SubmitButton>Enviar solicitação</SubmitButton>
    </ActionForm>
  );
}

export function ReplyForm({ ticketId, reopen }: { ticketId: string; reopen: boolean }) {
  return (
    <ActionForm action={replySupportTicket.bind(null, ticketId)} resetOnSuccess className="space-y-3">
      <Field label={reopen ? "Escrever de novo (reabre a solicitação)" : "Sua resposta"} htmlFor="sp-reply">
        <Textarea id="sp-reply" name="body" rows={4} required minLength={2} maxLength={SUPPORT_LIMITS.bodyMax} />
      </Field>
      <SubmitButton variant="secondary">Enviar mensagem</SubmitButton>
    </ActionForm>
  );
}

export function RatingForm({ current }: { current: { score: number; comment: string | null } | null }) {
  const [score, setScore] = useState(current?.score ?? 0);
  return (
    <ActionForm action={saveAppRating} className="space-y-3">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-fg">Sua nota</legend>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name="score" value={n} checked={score === n} onChange={() => setScore(n)} className="peer sr-only" aria-label={n === 1 ? "1 estrela" : `${n} estrelas`} />
              <span className="flex size-11 items-center justify-center rounded-2xl border border-line bg-surface-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                <Star className={cn("size-5", n <= score ? "fill-gold text-gold" : "text-dim")} aria-hidden />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Comentário (opcional)" htmlFor="rt-comment">
        <Textarea id="rt-comment" name="comment" rows={2} maxLength={SUPPORT_LIMITS.commentMax} defaultValue={current?.comment ?? ""} placeholder="O que está bom e o que pode melhorar?" />
      </Field>
      <SubmitButton variant="secondary" disabled={score === 0}>
        {current ? "Atualizar avaliação" : "Enviar avaliação"}
      </SubmitButton>
    </ActionForm>
  );
}
