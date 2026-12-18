import { EyeOff, ShieldCheck } from "lucide-react";

/** O que o painel mostra e o que nunca mostra (privacidade e autonomia do adolescente). */
export function PrivacyNote() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-2xl border border-line bg-surface px-4 py-3.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-fg">
          <ShieldCheck className="size-4 text-accent-bright" aria-hidden /> O que você acompanha
        </p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          Permissões, integrações, links de profissionais, tempo total de uso por dia e o histórico do que foi mudado aqui. Você pode pedir a exclusão da conta e dos dados.
        </p>
      </div>
      <div className="rounded-2xl border border-line bg-surface px-4 py-3.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-fg">
          <EyeOff className="size-4 text-accent-bright" aria-hidden /> O que continua só do adolescente
        </p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          Conversas com o assistente, diário, refeições, treinos, sono, peso, anotações e lembretes. O adolescente é avisado de cada mudança feita neste painel.
        </p>
      </div>
    </div>
  );
}
