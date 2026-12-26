"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { Field, Input, Select, Toggle } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { generateAiRecipes } from "../actions";

type Created = { recipes: Array<{ id: string; title: string }>; rejected: number };

export function AiRecipeForm({ allergiesLabel }: { allergiesLabel: string }) {
  const [created, setCreated] = useState<Created | null>(null);
  return (
    <div className="space-y-5">
      <ActionForm
        action={generateAiRecipes}
        keepOpen
        onSuccess={(result: FormResult) => {
          if (result.ok && result.data) setCreated(result.data as Created);
        }}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Refeição" htmlFor="ai-slot">
            <Select id="ai-slot" name="slot" defaultValue="">
              <option value="">Qualquer refeição</option>
              {MEAL_SLOTS.map((s) => (
                <option key={s} value={s}>
                  {SLOT_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tempo máximo" htmlFor="ai-time">
            <Select id="ai-time" name="maxMinutes" defaultValue="">
              <option value="">Sem limite</option>
              {[10, 15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Pedido (opcional)" htmlFor="ai-request" hint="Ex.: algo com frango e sem forno; lanche para levar ao trabalho ou à escola.">
          <Input id="ai-request" name="request" maxLength={200} />
        </Field>
        <div className="rounded-2xl border border-line bg-surface-2 px-4">
          <Toggle name="useHome" defaultChecked label="Priorizar o que tenho em casa" description="Usa os itens cadastrados na geladeira." />
        </div>
        <p className="text-xs leading-relaxed text-dim">
          A IA recebe seu padrão alimentar, preferências e restrições ({allergiesLabel}). Toda receita é verificada pelo app antes de ser salva: se citar algo que você não pode comer, ela é descartada.
        </p>
        <SubmitButton className="w-full">
          <Sparkles className="size-4" /> Gerar 3 receitas
        </SubmitButton>
      </ActionForm>

      {created && (
        <div className="rounded-2xl border border-accent-line bg-accent-soft p-4">
          <p className="text-sm font-semibold text-fg">Receitas criadas</p>
          <ul className="mt-2 space-y-1.5">
            {created.recipes.map((r) => (
              <li key={r.id}>
                <Link href={`/nutricao/receitas/${r.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2.5 text-sm font-medium text-fg hover:bg-surface-2">
                  <span className="truncate">{r.title}</span>
                  <ArrowRight className="size-4 shrink-0 text-accent" />
                </Link>
              </li>
            ))}
          </ul>
          {created.rejected > 0 && <p className="mt-2 text-xs text-muted">{created.rejected} sugestão(ões) descartada(s) pela verificação de segurança.</p>}
        </div>
      )}
    </div>
  );
}
