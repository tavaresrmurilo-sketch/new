import { AssistantFab } from "@/components/shell/assistant-fab";
import { BottomNav } from "@/components/shell/bottom-nav";
import { PushSync } from "@/components/shell/push-sync";
import { Sidebar } from "@/components/shell/sidebar";
import { requireProfile } from "@/lib/auth/session";
import { vapidConfig } from "@/lib/env";
import { logoutAction } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireProfile();
  return (
    <div className="app-backdrop min-h-dvh">
      <Sidebar userName={user.name} logout={logoutAction} />
      <div className="lg:pl-[248px]">
        <main className="mx-auto w-full max-w-[1180px] px-4 pb-[calc(120px+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-6 lg:px-10 lg:pb-16 lg:pt-10">
          {children}
        </main>
      </div>
      <AssistantFab />
      <BottomNav logout={logoutAction} />
      <PushSync publicKey={vapidConfig()?.publicKey ?? null} />
    </div>
  );
}
