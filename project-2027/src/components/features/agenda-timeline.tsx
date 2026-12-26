"use client";

import { BedDouble, CheckSquare, Moon, Sunrise } from "lucide-react";
import { useState } from "react";
import { EventForm, type EventDefaults } from "@/app/(app)/agenda/_components/event-form";
import Link from "@/components/ui/link";
import { Sheet } from "@/components/ui/sheet";
import { AppleIcon, CalendarIcon, DumbbellIcon } from "@/components/ui/symbols";
import { cn } from "@/lib/cn";
import type { AgendaItem } from "@/lib/data/agenda";
import { categoryColor } from "@/lib/labels";

function iconFor(item: AgendaItem) {
  const cls = "size-4";
  switch (item.kind) {
    case "treino":
      return <DumbbellIcon className={cls} />;
    case "refeicao":
      return <AppleIcon className={cls} />;
    case "sono":
      return item.title === "Acordar" ? <Sunrise className={cls} /> : <Moon className={cls} />;
    case "tarefa":
      return <CheckSquare className={cls} />;
    case "descanso":
      return <BedDouble className={cls} />;
    default:
      return <CalendarIcon className={cls} />;
  }
}

function colorFor(item: AgendaItem): string {
  if (item.kind === "treino") return "var(--color-accent)";
  if (item.kind === "refeicao" || item.kind === "sono") return "var(--color-dim)";
  if (item.kind === "google") return "var(--color-silver)";
  return categoryColor(item.category);
}

/**
 * Linha do tempo do dia. Itens já passados ficam esmaecidos. Com `events`, os compromissos
 * do app abrem o painel de edição ao toque.
 */
export function AgendaTimeline({
  items,
  nowTime,
  compact = false,
  emptyText = "Nada marcado para este dia.",
  events,
  googleConnected = false,
}: {
  items: AgendaItem[];
  nowTime?: string;
  compact?: boolean;
  emptyText?: string;
  events?: Record<string, EventDefaults>;
  googleConnected?: boolean;
}) {
  const [editing, setEditing] = useState<{ event: EventDefaults; occurrence: string } | null>(null);
  if (items.length === 0) return <p className="py-6 text-center text-sm text-muted">{emptyText}</p>;
  return (
    <>
    <ol className="relative">
      {items.map((item, i) => {
        const endRef = item.end ?? item.start;
        const past = Boolean(nowTime && !item.allDay && endRef && endRef < nowTime);
        const content = (
          <div className="flex items-start gap-3 py-2.5">
            <div className="w-12 shrink-0 pt-0.5 text-right">
              <span className={cn("num text-[15px] tabular-nums", past ? "text-dim" : "font-semibold text-fg")}>{item.allDay ? "Dia" : item.start}</span>
              {!compact && item.end && <span className="block text-xs tabular-nums text-dim">{item.end}</span>}
            </div>
            <div className="relative flex flex-col items-center self-stretch">
              <span
                className={cn("mt-1 flex size-7 items-center justify-center rounded-full border border-line bg-surface-2", past && "opacity-55")}
                style={{ color: colorFor(item) }}
              >
                {iconFor(item)}
              </span>
              {i < items.length - 1 && <span className="mt-1 w-px flex-1 bg-line" aria-hidden />}
            </div>
            <div className="min-w-0 flex-1 pb-1 pt-0.5">
              <p className={cn("truncate text-[15px] font-medium", past ? "text-dim" : "text-fg", item.done && "line-through decoration-dim")}>{item.title}</p>
              {(item.meta || item.location) && (
                <p className={cn("truncate text-xs", past ? "text-dim" : "text-muted")}>{[item.meta, item.location].filter(Boolean).join(" · ")}</p>
              )}
            </div>
            {item.done && <span className="mt-1 text-xs font-semibold text-ok">Feito</span>}
          </div>
        );
        const editable = item.kind === "evento" && item.sourceId && events?.[item.sourceId];
        return (
          <li key={item.key}>
            {editable ? (
              <button
                type="button"
                onClick={() => setEditing({ event: events![item.sourceId!], occurrence: item.date })}
                className="-mx-2 block w-[calc(100%+1rem)] rounded-xl px-2 text-left hover:bg-surface-2"
              >
                {content}
              </button>
            ) : item.href ? (
              <Link href={item.href} prefetch={false} className="-mx-2 block rounded-xl px-2 hover:bg-surface-2">
                {content}
              </Link>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ol>
    <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Editar compromisso">
      {editing && <EventForm defaults={editing.event} googleConnected={googleConnected} occurrence={editing.occurrence} />}
    </Sheet>
    </>
  );
}
