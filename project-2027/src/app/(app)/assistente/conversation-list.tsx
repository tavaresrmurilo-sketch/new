"use client";

import { MessageSquare, Plus, Trash2 } from "lucide-react";
import Link from "@/components/ui/link";
import { useSheet } from "@/components/ui/sheet";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { cn } from "@/lib/cn";
import { deleteConversation } from "./actions";

export type ConversationItem = { id: string; title: string; when: string };

export function ConversationList({ items, activeId }: { items: ConversationItem[]; activeId: string | null }) {
  const sheet = useSheet();
  return (
    <div className="space-y-1">
      <Link
        href="/assistente"
        onClick={() => sheet?.close()}
        className={cn(
          "mb-3 flex h-11 items-center gap-2 rounded-2xl border px-3.5 text-sm font-semibold transition-colors",
          activeId === null ? "border-accent-line bg-accent-soft text-accent-bright" : "border-line text-fg hover:border-line-strong hover:bg-surface-2",
        )}
      >
        <Plus className="size-4" /> Nova conversa
      </Link>
      {items.length === 0 && <p className="px-2 py-4 text-sm text-dim">Suas conversas aparecem aqui.</p>}
      <ul className="space-y-0.5">
        {items.map((c) => (
          <li key={c.id} className="group relative">
            <Link
              href={`/assistente?c=${c.id}`}
              onClick={() => sheet?.close()}
              aria-current={c.id === activeId ? "page" : undefined}
              className={cn(
                "flex items-start gap-2.5 rounded-xl px-3 py-2.5 pr-11 transition-colors",
                c.id === activeId ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <MessageSquare className="mt-0.5 size-4 shrink-0 text-dim" />
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] font-medium">{c.title}</span>
                <span className="block text-xs text-dim">{c.when}</span>
              </span>
            </Link>
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 opacity-100 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
              <ConfirmButton action={deleteConversation.bind(null, c.id)} size="icon-sm" confirmLabel="Excluir?" ariaLabel={`Excluir conversa ${c.title}`}>
                <Trash2 className="size-3.5" />
              </ConfirmButton>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
