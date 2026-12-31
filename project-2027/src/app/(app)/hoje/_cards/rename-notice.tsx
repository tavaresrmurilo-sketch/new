import { X } from "lucide-react";
import { LogoMark } from "@/components/shell/logo";
import { ActionButton } from "@/components/ui/confirm-button";
import Link from "@/components/ui/link";
import { APP_NAME, FORMER_NAME } from "@/lib/brand";
import { closeRenameNotice } from "../actions";

/** Aviso temporário da mudança de nome, para quem já conhecia o app pelo anterior (src/lib/rename-notice.ts). */
export function RenameNotice() {
  return (
    <section aria-labelledby="nome-novo-titulo" data-testid="nome-novo" className="u-mt-30 u-rounded-22 border border-accent-line bg-accent-soft px-4 pb-1 pt-3">
      <div className="flex items-center gap-2.5">
        <LogoMark className="size-7" />
        <h2 id="nome-novo-titulo" className="num min-w-0 flex-1 text-[17px] font-bold leading-snug text-fg sm:text-[19px]">
          O {FORMER_NAME} agora é {APP_NAME}
        </h2>
        <ActionButton action={closeRenameNotice} variant="ghost" size="icon-sm" ariaLabel="Fechar o aviso do nome novo" title="Fechar" className="-my-2 -mr-3 size-11">
          <X className="size-5" aria-hidden />
        </ActionButton>
      </div>
      <p className="mt-1 text-[15px] leading-snug text-muted">Sua conta, seu acesso e seu histórico continuam iguais.</p>
      <Link href="/ajuda/nome-novo" className="num inline-flex min-h-11 items-center text-base font-bold text-go underline-offset-4 hover:underline">
        Atualizar o ícone do aparelho
      </Link>
    </section>
  );
}
