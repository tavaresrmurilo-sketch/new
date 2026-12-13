import { History } from "lucide-react";
import { ActionButton } from "@/components/ui/confirm-button";
import type { LegacyItem } from "@/lib/legacy-content";
import { applyLegacyUpdates, keepLegacyContent } from "./actions";

const KIND_LABEL: Record<LegacyItem["kind"], string> = { habito: "Hábito", ficha: "Foco da ficha", marco: "Marco pessoal" };

/**
 * Conteúdos de uma versão antiga do app ainda na conta (lista em lib/legacy-content). Nada muda
 * sem a escolha da pessoa: trocar mantém o histórico; manter esconde a sugestão.
 */
export function LegacyReview({ items }: { items: LegacyItem[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="legacy-title" className="mb-5 rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <h2 id="legacy-title" className="flex items-center gap-2 text-[15px] font-semibold text-fg">
        <History className="size-4 text-accent-bright" aria-hidden /> Conteúdos de uma versão antiga do app
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Sua conta foi criada quando o app era de uso pessoal e recebeu estes itens automaticamente. Quer trocá-los pelos equivalentes gerais? O
        histórico de registros é mantido.
      </p>
      <ul className="mt-3 space-y-1.5">
        {items.map((item, i) => (
          <li key={`${item.kind}-${i}`} className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
            <span className="text-xs font-semibold uppercase tracking-wider text-dim">{KIND_LABEL[item.kind]}</span>
            {item.kind === "ficha" && <span className="text-xs text-dim"> · {item.planName}</span>}
            <span className="mt-0.5 block text-fg">
              <span className="text-muted line-through decoration-dim/60">{item.from}</span> → {item.to}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton action={applyLegacyUpdates} variant="primary" size="sm">
          Trocar pelos itens gerais
        </ActionButton>
        <ActionButton action={keepLegacyContent} variant="ghost" size="sm">
          Manter como está
        </ActionButton>
      </div>
    </section>
  );
}
