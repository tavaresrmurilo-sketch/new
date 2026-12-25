import { BellOff, CheckCheck, Clock, Mail, MailOpen, Settings2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CATEGORY_ICON } from "@/components/features/notification-icon";
import { Card, CardBody } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { capitalize, diffDays, formatDateLong, zonedNow } from "@/lib/dates";
import { CATEGORY_KEYS, isNotificationCategory, NOTIFICATION_CATEGORIES, openPath, type NotificationCategory } from "@/lib/notification-categories";
import { categorySummary, countUnread, decodeCursor, listNotifications, NOTIFICATION_RETENTION_DAYS, type InboxItem } from "@/lib/notifications";
import { countSubscriptions } from "@/lib/push";
import { getTodayReminders } from "@/lib/reminders-today";
import { trackFeature } from "@/lib/activity";
import { markAllNotificationsRead, setNotificationRead } from "./actions";

export const metadata: Metadata = { title: "Notificações" };

type Filters = { unread: boolean; category: NotificationCategory | null };

function filterHref(f: Filters, cursor?: string): string {
  const q = new URLSearchParams();
  if (f.unread) q.set("filtro", "nao-lidas");
  if (f.category) q.set("categoria", f.category);
  if (cursor) q.set("antes", cursor);
  const s = q.toString();
  return s ? `/notificacoes?${s}` : "/notificacoes";
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      prefetch={false}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors", active ? "bg-accent text-white" : "bg-surface-3 text-muted hover:text-fg")}
    >
      {children}
    </Link>
  );
}

function dayLabel(date: string, today: string): string {
  const diff = diffDays(today, date);
  if (diff === 0) return "Hoje";
  if (diff === -1) return "Ontem";
  return capitalize(formatDateLong(date));
}

function groupByDay(items: InboxItem[], tz: string, today: string): Array<{ label: string; items: Array<InboxItem & { time: string }> }> {
  const groups: Array<{ date: string; label: string; items: Array<InboxItem & { time: string }> }> = [];
  for (const item of items) {
    const z = zonedNow(tz, item.createdAt);
    let group = groups[groups.length - 1];
    if (!group || group.date !== z.date) {
      group = { date: z.date, label: dayLabel(z.date, today), items: [] };
      groups.push(group);
    }
    group.items.push({ ...item, time: z.time });
  }
  return groups;
}

/** Próximos lembretes de hoje (os mesmos da tela "Lembretes de hoje"), sem atrasar a lista. */
async function UpcomingToday() {
  const { user, profile } = await getContext();
  const { items } = await getTodayReminders({ profile, birthDate: user.birthDate });
  const upcoming = items.filter((i) => i.status === "proximo").slice(0, 3);
  if (upcoming.length === 0) return null;
  return (
    <Card className="mb-4">
      <CardBody className="pt-4">
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="label-caps flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden /> A seguir hoje
          </p>
          <Link href="/ajustes/lembretes" className="-my-3.5 -mr-2 inline-flex min-h-11 shrink-0 items-center px-2 text-xs font-semibold text-accent-bright hover:underline">
            Adiar ou pular
          </Link>
        </div>
        <ul className="space-y-1.5">
          {upcoming.map((r) => (
            <li key={r.key} className="flex items-baseline gap-3 text-sm">
              <span className="num w-11 shrink-0 font-bold tabular-nums text-fg">{r.time}</span>
              <span className="min-w-0 truncate text-muted">{r.title}</span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

export default async function NotificationsPage({ searchParams }: PageProps<"/notificacoes">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const filters: Filters = { unread: one(sp.filtro) === "nao-lidas", category: isNotificationCategory(one(sp.categoria)) ? (one(sp.categoria) as NotificationCategory) : null };
  const before = decodeCursor(one(sp.antes));
  const { user, tz, today } = await getContext();
  const [{ items, next }, summary, unread, devices] = await Promise.all([
    listNotifications(user.id, { unread: filters.unread, category: filters.category, before }),
    categorySummary(user.id),
    countUnread(user.id),
    countSubscriptions(user.id),
  ]);
  const present = CATEGORY_KEYS.filter((c) => summary.some((s) => s.category === c && s.total > 0));
  const filtered = filters.unread || filters.category !== null;
  const groups = groupByDay(items, tz, today);
  await trackFeature(user.id, "notificacoes");

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        eyebrow="Central"
        title="Notificações"
        subtitle={unread > 0 ? `${unread === 1 ? "1 não lida" : `${unread} não lidas`}. Toque num aviso para abrir a tela dele.` : "Tudo lido. Toque num aviso para abrir a tela dele."}
        actions={
          <>
            {unread > 0 && (
              <ActionButton action={markAllNotificationsRead.bind(null, filters.category)} variant="secondary" size="sm">
                <CheckCheck className="size-4" /> {filters.category ? "Marcar lidas" : "Marcar todas como lidas"}
              </ActionButton>
            )}
            <LinkButton href="/ajustes#notificacoes" variant="ghost" size="icon" aria-label="Configurar notificações" title="Configurar notificações">
              <Settings2 className="size-[18px]" />
            </LinkButton>
          </>
        }
      />

      {devices === 0 && (
        <div className="mb-4 flex items-start gap-3 rounded-card border border-warn-line bg-warn-soft p-4">
          <BellOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
          <p className="text-sm text-fg">
            Os avisos ficam guardados aqui, mas os lembretes só chegam ao celular com as notificações ativas.{" "}
            <Link href="/ajustes#notificacoes" className="font-semibold text-accent-bright underline underline-offset-2">
              Ativar neste aparelho
            </Link>
          </p>
        </div>
      )}

      {!filtered && !before && (
        <Suspense fallback={null}>
          <UpcomingToday />
        </Suspense>
      )}

      {/* relative: os textos só para leitor de tela ficam presos nesta faixa (sem isso, a página inteira rolava para o lado). */}
      <nav aria-label="Filtros" className="no-scrollbar relative -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        <Chip href={filterHref({ unread: false, category: null })} active={!filtered}>
          Todas
        </Chip>
        <Chip href={filterHref({ unread: true, category: filters.category })} active={filters.unread}>
          Não lidas{unread > 0 ? ` (${unread})` : ""}
        </Chip>
        {present.map((c) => {
          const s = summary.find((x) => x.category === c);
          const active = filters.category === c;
          return (
            <Chip key={c} href={filterHref({ unread: filters.unread, category: active ? null : c })} active={active}>
              {NOTIFICATION_CATEGORIES[c].short}
              {s && s.unread > 0 && (
                <>
                  <span className="size-1.5 rounded-full bg-accent" aria-hidden />
                  <span className="sr-only"> (com não lidas)</span>
                </>
              )}
            </Chip>
          );
        })}
      </nav>

      <Card>
        <CardBody className="pt-3">
          {items.length === 0 ? (
            filtered ? (
              <EmptyState
                title="Nada por aqui"
                description={filters.unread ? "Nenhuma notificação não lida com esse filtro." : "Nenhuma notificação desse tipo nos últimos 90 dias."}
                action={
                  <LinkButton href="/notificacoes" variant="secondary" size="sm">
                    Ver todas
                  </LinkButton>
                }
              />
            ) : (
              <EmptyState
                title="Nenhuma notificação ainda"
                description="Os lembretes que chegarem ao celular, os comunicados da equipe e os avisos de convites ficam guardados aqui, para você ver depois."
              />
            )
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <section key={g.label} aria-label={g.label}>
                  <h2 className="label-caps mb-1 mt-2">{g.label}</h2>
                  <ul className="divide-y divide-line">
                    {g.items.map((item) => {
                      const Icon = CATEGORY_ICON[item.category] ?? CATEGORY_ICON.sistema;
                      const isUnread = item.readAt === null;
                      return (
                        <li key={item.id} className="flex items-start gap-2 py-2.5" data-notification={isUnread ? "nao-lida" : "lida"}>
                          {/* Link comum (não <Link>): a abertura passa pelo servidor, que marca como lida e redireciona. */}
                          <a href={openPath(item.id)} className="-mx-2 flex min-w-0 flex-1 items-start gap-3 rounded-2xl px-2 py-1 transition-colors hover:bg-surface-2">
                            <span className="relative mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl bg-surface-3">
                              <Icon className={cn("size-[18px]", isUnread ? "text-accent" : "text-dim")} aria-hidden />
                              {isUnread && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-accent ring-2 ring-surface" aria-hidden />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className={cn("truncate text-[15px] leading-snug", isUnread ? "font-bold text-fg" : "font-medium text-muted")}>
                                  {isUnread && <span className="sr-only">Não lida: </span>}
                                  {item.title}
                                </span>
                                <span className="num shrink-0 text-xs tabular-nums text-dim">{item.time}</span>
                              </span>
                              <span className={cn("mt-0.5 block text-xs leading-relaxed text-muted", item.category !== "comunicados" && "line-clamp-2")}>{item.body}</span>
                              <span className="mt-1 block text-[11px] text-dim">
                                {NOTIFICATION_CATEGORIES[item.category]?.label ?? "Sistema"}
                                {!item.pushed && " · só na central"}
                              </span>
                            </span>
                          </a>
                          <ActionButton
                            action={setNotificationRead.bind(null, item.id, isUnread)}
                            variant="ghost"
                            size="icon-sm"
                            className="mt-1.5"
                            ariaLabel={isUnread ? `Marcar como lida: ${item.title}` : `Marcar como não lida: ${item.title}`}
                            title={isUnread ? "Marcar como lida" : "Marcar como não lida"}
                          >
                            {isUnread ? <MailOpen className="size-4" /> : <Mail className="size-4" />}
                          </ActionButton>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
          {next && (
            <div className="mt-3 border-t border-line pt-3 text-center">
              <LinkButton href={filterHref(filters, next)} variant="ghost" size="sm">
                Mostrar mais antigas
              </LinkButton>
            </div>
          )}
        </CardBody>
      </Card>

      <p className="mt-4 px-1 text-xs leading-relaxed text-dim">
        O histórico fica guardado por {NOTIFICATION_RETENTION_DAYS} dias. Um aviso repetido, como o da água, substitui o anterior ainda não lido, e cada lembrete sai uma única vez. Escolha o que recebe em{" "}
        <Link href="/ajustes#notificacoes" className="font-semibold text-accent-bright hover:underline">
          Ajustes › Notificações
        </Link>
        .
      </p>
    </div>
  );
}
