import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AccountNotices } from "@/components/shell/account-notices";
import { Announcements } from "@/components/shell/announcements";
import { AssistantFab } from "@/components/shell/assistant-fab";
import { BrandBar } from "@/components/shell/brand-bar";
import { FlashMessages } from "@/components/shell/flash-messages";
import { OfflineSync } from "@/components/shell/offline-sync";
import { BottomNav } from "@/components/shell/bottom-nav";
import { PushSync } from "@/components/shell/push-sync";
import { ResumeRefresh } from "@/components/shell/resume-refresh";
import { Sidebar } from "@/components/shell/sidebar";
import { UsageTracker } from "@/components/shell/usage-tracker";
import { recordActivity } from "@/lib/activity";
import { anonymize } from "@/lib/auth/rate-limit";
import { getSession, requireProfile } from "@/lib/auth/session";
import { isEnabled } from "@/lib/flags";
import { countUnread } from "@/lib/notifications";
import { isSupervised, todayUsage } from "@/lib/family/service";
import { zonedNow } from "@/lib/dates";
import { ageOn, isMinorOrUnknown } from "@/lib/profile-options";
import { vapidConfig } from "@/lib/env";
import { logoutAction } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireProfile();
  const session = await getSession();
  // Tempo de uso: só para menores (o total do dia aparece no painel da família).
  const minor = isMinorOrUnknown(ageOn(user.birthDate, zonedNow("America/Sao_Paulo").date));
  const [, unread, usage, supervised] = await Promise.all([
    recordActivity(user.id),
    countUnread(user.id),
    minor ? todayUsage(user.id) : null,
    minor ? isSupervised(user.id) : false,
  ]);
  return (
    <div className="min-h-dvh bg-bg">
      <Sidebar userName={user.name} logout={logoutAction} unread={unread} />
      <div className="lg:pl-[248px]">
        <main className="relative mx-auto w-full max-w-[1180px] px-(--page-x) pb-[calc(var(--nav-h)+4rem+env(safe-area-inset-bottom))] pt-[calc(22*var(--u)+env(safe-area-inset-top))] lg:pb-16 lg:pt-10">
          <BrandBar />
          <AccountNotices user={user} />
          {supervised && (
            <Link
              href="/ajustes#familia"
              className="mb-6 inline-flex max-w-full items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-fg"
              data-testid="supervisao-ativa"
            >
              <ShieldCheck className="size-3.5 shrink-0 text-accent" aria-hidden />
              <span className="truncate">Supervisão da família ativa · ver o que foi aplicado</span>
            </Link>
          )}
          {usage && <UsageTracker initialMinutes={usage.minutes} limit={usage.limit} />}
          <Suspense fallback={null}>
            <Announcements userId={user.id} />
          </Suspense>
          {children}
        </main>
        <Suspense fallback={null}>
          <FlashMessages />
        </Suspense>
      </div>
      {(await isEnabled("assistente")) && <AssistantFab />}
      <BottomNav logout={logoutAction} unread={unread} />
      <PushSync publicKey={vapidConfig()?.publicKey ?? null} session={anonymize(`sessao:${session?.sessionId ?? ""}`)} />
      <OfflineSync />
      <ResumeRefresh />
    </div>
  );
}
