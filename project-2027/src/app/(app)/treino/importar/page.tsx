import { and, isNull } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { assistantMode } from "@/lib/ai/engine";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import { exercises } from "@/lib/db/schema";
import { SheetImporter } from "./sheet-importer";

export const metadata: Metadata = { title: "Importar ficha" };

const AI_REASON: Record<string, string | null> = {
  sem_chave: null,
  idade: "disponível só para maiores de 18 anos.",
  nao_liberada: "a leitura com IA ainda não foi liberada; a leitura no aparelho funciona normalmente.",
  desativado: "ative o uso de IA em Ajustes › Assistente, se quiser.",
  sem_consentimento: "autorize o envio de dados ao provedor de IA em Ajustes › Assistente, se quiser.",
};

/** Importar fichas de outros apps ou da academia: texto, foto/captura (lida no aparelho), PDF ou do zero. */
export default async function ImportSheetPage() {
  const { profile, age } = await getContext();
  const mode = await assistantMode(profile, age);
  // Nomes da biblioteca: só para indicar na revisão quais exercícios têm demonstração.
  const library = await db
    .select({ id: exercises.id, name: exercises.name })
    .from(exercises)
    .where(and(isNull(exercises.userId), isNull(exercises.archivedAt)));
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/treino/fichas" className="-ml-2 mb-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Fichas
      </Link>
      <PageHeader
        eyebrow="Fichas"
        title="Importar ficha"
        subtitle="Traga o treino que você recebeu da academia ou do personal. Você confere e corrige tudo antes de salvar; nada é trocado ou gerado automaticamente."
      />
      <SheetImporter library={library} ai={{ available: mode.mode === "ia", reason: mode.mode === "ia" ? null : (AI_REASON[mode.reason] ?? null) }} />
    </div>
  );
}
