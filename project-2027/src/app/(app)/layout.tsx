import { Suspense } from "react";
import { AccountNotices } from "@/components/shell/account-notices";
import { Announcements } from "@/components/shell/announcements";
import { AssistantFab } from "@/components/shell/assistant-fab";
import { FlashMessages } from "@/components/shell/flash-messages";
import { OfflineSync } from "@/components/shell/offline-sync";
import { BottomNav } from "@/components/shell/bottom-nav";
import { PushSync } from "@/components/shell/push-sync";
import { ResumeRefresh } from "@/components/shell/resume-refresh";
import { Sidebar } from "@/components/shell/sidebar";
import { recordActivity } from "@/lib/activity";
import { requireProfile } from "@/lib/auth/session";
import { isEnabled } from "@/lib/flags";
import { countUnread } from "@/lib/notifications";
import { vapidConfig } from "@/lib/env";
import { logoutAction } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireProfile();
  const [, unread] = await Promise.all([recordActivity(user.id), countUnread(user.id)]);
  return (
    <div className="app-backdrop min-h-dvh">
      <Sidebar userName={user.name} logout={logoutAction} unread={unread} />
      <div className="lg:pl-[248px]">
        <main className="mx-auto w-full max-w-[1180px] px-4 pb-[calc(120px+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-6 lg:px-10 lg:pb-16 lg:pt-10">
          <AccountNotices user={user} />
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
      <PushSync publicKey={vapidConfig()?.publicKey ?? null} />
      <OfflineSync />
      <ResumeRefresh />
    </div>
  );
}
