import { Sparkles } from "lucide-react";
import Link from "@/components/ui/link";
import { isEnabled } from "@/lib/flags";

/** Perguntas prontas: abrem o assistente, que responde com os dados da própria pessoa. */
export async function AskAssistant({ questions, className }: { questions: string[]; className?: string }) {
  if (!(await isEnabled("assistente"))) return null;
  return (
    <section aria-label="Perguntar ao assistente" className={className}>
      <p className="group-title flex items-center gap-1.5">
        <Sparkles className="size-3.5 text-accent" aria-hidden /> Pergunte ao assistente
      </p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {questions.map((q) => (
          <li key={q}>
            <Link
              href={`/assistente?q=${encodeURIComponent(q)}`}
              prefetch={false}
              className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 py-2 text-left text-[14px] font-medium leading-snug text-muted transition-colors hover:border-accent-line hover:bg-surface-2 hover:text-fg"
            >
              {q}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
