import { eq } from "drizzle-orm";
import { Megaphone } from "lucide-react";
import { dismissAnnouncement } from "@/app/(app)/announcement-actions";
import { ActionButton } from "@/components/ui/confirm-button";
import { activeAnnouncementsFor } from "@/lib/announcements";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { isEnabled } from "@/lib/flags";
import { cn } from "@/lib/cn";

/** Comunicados da equipe no topo do app (até 3), que a pessoa pode dispensar. */
export async function Announcements({ userId }: { userId: string }) {
  if (!(await isEnabled("comunicados"))) return null;
  const [account] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, userId)).limit(1);
  const items = await activeAnnouncementsFor(userId, account?.plan ?? "free");
  if (items.length === 0) return null;
  return (
    <div className="mb-5 space-y-2" role="region" aria-label="Comunicados">
      {items.map((a) => (
        <div
          key={a.id}
          className={cn(
            "flex items-start gap-3 rounded-2xl border px-4 py-3",
            a.level === "importante" ? "border-accent-line bg-accent-soft" : "border-line bg-surface",
          )}
        >
          <Megaphone className="mt-0.5 size-4 shrink-0 text-accent-bright" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-fg">{a.title}</p>
            <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-muted">{a.body}</p>
          </div>
          <ActionButton action={dismissAnnouncement.bind(null, a.id)} variant="ghost" size="sm">
            Dispensar
          </ActionButton>
        </div>
      ))}
    </div>
  );
}
