import { ArrowLeft, BellOff, BellRing, Check, Clock, MoonStar, SkipForward, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { countSubscriptions } from "@/lib/push";
import { REMINDER_WINDOW } from "@/lib/reminders";
import { getTodayReminders, type ReminderStatus } from "@/lib/reminders-today";
import { restoreReminderToday, skipReminderToday, snoozeReminderToday } from "./actions";

export const metadata: Metadata = { title: "Lembretes de hoje" };

const STATUS: Record<ReminderStatus, { label: string; tone: "accent" | "ok" | "warn" | undefined }> = {
  proximo: { label: "Próximo", tone: "accent" },
  enviado: { label: "Enviado", tone: "ok" },
  adiado: { label: "Adiado", tone: "warn" },
  pulado: { label: "Pulado hoje", tone: undefined },
  perdido: { label: "Não enviado", tone: undefined },
};

export default async function TodayRemindersPage() {
  const { user, profile } = await getContext();
  const prefs = { ...DEFAULT_NOTIFICATION_PREFS, ...profile.notificationPrefs };
  const [{ items }, devices] = await Promise.all([getTodayReminders({ profile, birthDate: user.birthDate }), countSubscriptions(user.id)]);
  const upcoming = items.filter((i) => i.status === "proximo");

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/ajustes#notificacoes" className="-ml-2 mb-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Ajustes
      </Link>
      <PageHeader eyebrow="Notificações" title="Lembretes de hoje" subtitle="Ajuste só o dia de hoje: adie ou pule um lembrete. Os horários de sempre ficam em Ajustes › Notificações." />

      {devices === 0 && (
        <div className="mb-4 flex items-start gap-3 rounded-card border border-warn-line bg-warn-soft p-4">
          <BellOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
          <p className="text-sm text-fg">
            Nenhum aparelho com notificações ativas nesta conta: os lembretes abaixo não vão chegar.{" "}
            <Link href="/ajustes#notificacoes" className="font-semibold text-accent-bright underline underline-offset-2">
              Ativar neste aparelho
            </Link>
          </p>
        </div>
      )}

      <Card>
        <CardBody className="pt-5">
          {items.length === 0 ? (
            <EmptyState title="Nenhum lembrete para hoje" description="Ligue os tipos de lembrete que quiser em Ajustes › Notificações." />
          ) : (
            <ol className="divide-y divide-line">
              {items.map((item) => {
                const status = STATUS[item.status];
                const editable = item.status === "proximo" || item.status === "perdido";
                const faded = item.status === "pulado" || item.status === "perdido";
                return (
                  <li key={item.key} className="flex items-start gap-3 py-3.5">
                    {/* Pulados e não enviados ficam em tom suave (cor do texto, sem opacidade: o contraste continua AA). */}
                    <span className={cn("num w-12 shrink-0 pt-0.5 text-lg font-bold tabular-nums", faded ? "text-muted" : "text-fg")}>{item.time}</span>
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-[15px] font-semibold leading-snug", faded ? "text-muted" : "text-fg")}>{item.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">{item.body}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone={status.tone}>{item.status === "adiado" && item.snoozedTo ? `Adiado para ${item.snoozedTo}` : status.label}</Badge>
                        {item.essential && <span className="text-[11px] text-dim">Compromisso: passa pelo horário silencioso</span>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {editable && (
                        <>
                          <SheetButton title="Adiar lembrete" description={`"${item.title}" sai mais tarde, só hoje.`} ariaLabel={`Adiar ${item.title}`} icon={<Clock className="size-4" />} variant="ghost" size="icon-sm">
                            <div className="grid grid-cols-3 gap-2">
                              {([30, 60, 120] as const).map((m) => (
                                <ActionButton key={m} action={snoozeReminderToday.bind(null, item.key, m)} variant="secondary" size="lg" closeSheet>
                                  {m < 60 ? `+${m} min` : `+${m / 60} h`}
                                </ActionButton>
                              ))}
                            </div>
                            <p className="mt-3 text-xs text-dim">Conta a partir de agora ou do horário do lembrete, o que for mais tarde.</p>
                          </SheetButton>
                          <ActionButton action={skipReminderToday.bind(null, item.key)} variant="ghost" size="icon-sm" ariaLabel={`Pular hoje: ${item.title}`} title="Pular hoje">
                            <SkipForward className="size-4" />
                          </ActionButton>
                        </>
                      )}
                      {(item.status === "pulado" || item.status === "adiado") && (
                        <ActionButton action={restoreReminderToday.bind(null, item.key)} variant="ghost" size="sm" ariaLabel={`Desfazer: ${item.title}`}>
                          <Undo2 className="size-4" /> Desfazer
                        </ActionButton>
                      )}
                      {item.status === "enviado" && <Check className="size-4 text-ok" aria-label="enviado" />}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </CardBody>
      </Card>

      <ul className="mt-5 space-y-2.5 px-1 text-xs leading-relaxed text-dim">
        <li className="flex items-start gap-2">
          <BellRing className="mt-0.5 size-3.5 shrink-0" aria-hidden />O app confere os lembretes a cada 15 minutos, 24 horas por dia: cada um chega no horário ou até cerca de {REMINDER_WINDOW.early} minutos antes ou depois.
          {upcoming.length > 0 ? ` Faltam ${upcoming.length} hoje.` : ""}
        </li>
        <li className="flex items-start gap-2">
          <MoonStar className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {prefs.quietHours ? `Horário silencioso: ${prefs.quietStart ?? "22:00"} às ${prefs.quietEnd ?? "07:00"} (só compromissos e tarefas com horário passam).` : "Horário silencioso desligado."}
          {prefs.maxPerDay ? ` Limite de ${prefs.maxPerDay} lembretes por dia.` : ""}
        </li>
      </ul>
    </div>
  );
}
