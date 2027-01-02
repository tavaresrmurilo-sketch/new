import { ShieldCheck } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { AccountNotices } from "@/components/shell/account-notices";
import { Announcements } from "@/components/shell/announcements";
import { AssistantFab } from "@/components/shell/assistant-fab";
import { BottomNav } from "@/components/shell/bottom-nav";
import { FlashMessages } from "@/components/shell/flash-messages";
import { AppFrame } from "@/components/shell/frame";
import { NavigationProvider } from "@/components/shell/navigation";
import { OfflineSync } from "@/components/shell/offline-sync";
import { OpeningMemory } from "@/components/shell/opening-memory";
import { PushSync } from "@/components/shell/push-sync";
import { ResumeRefresh } from "@/components/shell/resume-refresh";
import { ScreenSwap, WaitingScreen } from "@/components/shell/screen-swap";
import { Sidebar } from "@/components/shell/sidebar";
import { SmartPreload } from "@/components/shell/smart-preload";
import { UsageTracker } from "@/components/shell/usage-tracker";
import Link from "@/components/ui/link";
import { recordActivity } from "@/lib/activity";
import { afterResponse } from "@/lib/after-response";
import { anonymize } from "@/lib/auth/rate-limit";
import { getSession, requireProfile } from "@/lib/auth/session";
import { zonedNow } from "@/lib/dates";
import { PRELOAD } from "@/lib/economy";
import { vapidConfig } from "@/lib/env";
import { isSupervised, todayUsage } from "@/lib/family/service";
import { economyLevel, isEnabled } from "@/lib/flags";
import { countUnread } from "@/lib/notifications";
import { ageOn, isMinorOrUnknown } from "@/lib/profile-options";
import { currentTheme } from "@/lib/theme-cookie";
import { logoutAction } from "../(auth)/logout-action";

/*
 * A moldura do app (marca, barra inferior e a estrutura da tela) sai na hora, sem esperar o banco: com o servidor
 * parado há alguns minutos, eram segundos de tela vazia. Tudo o que é da pessoa vem em seguida, na mesma resposta,
 * cada parte no seu `Suspense`. Por isso este layout não pode ter `await` fora deles.
 */

async function personName(): Promise<string> {
  return (await getSession())?.user.name ?? "";
}

async function unreadNotifications(): Promise<number> {
  const session = await getSession();
  return session ? countUnread(session.user.id) : 0;
}

/** Só para menores: o aviso de supervisão e o tempo de uso (o total do dia aparece no painel da família). */
async function MinorNotices({ userId }: { userId: string }) {
  const [usage, supervised] = await Promise.all([todayUsage(userId), isSupervised(userId)]);
  return (
    <>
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
      <UsageTracker initialMinutes={usage.minutes} limit={usage.limit} />
    </>
  );
}

/** Daqui para dentro, só com a conta conferida: sem sessão, a pessoa vai para "Entrar" e a tela não é montada. */
async function SignedIn({ children }: { children: ReactNode }) {
  const [{ user }, theme, level] = await Promise.all([requireProfile(), currentTheme(), economyLevel()]);
  afterResponse("atividade", () => recordActivity(user.id));
  return (
    <>
      <AccountNotices user={user} />
      {isMinorOrUnknown(ageOn(user.birthDate, zonedNow("America/Sao_Paulo").date)) && <MinorNotices userId={user.id} />}
      <Suspense fallback={null}>
        <Announcements userId={user.id} />
      </Suspense>
      {children}
      <OpeningMemory theme={theme} />
      <SmartPreload {...PRELOAD[level]} />
    </>
  );
}

async function AssistantButton() {
  return (await isEnabled("assistente")) ? <AssistantFab /> : null;
}

async function DevicePush() {
  const session = await getSession();
  return session && <PushSync publicKey={vapidConfig()?.publicKey ?? null} session={anonymize(`sessao:${session.sessionId}`)} />;
}

export default function AppLayout({ children }: { children: ReactNode }) {
  // Sem `await`: as duas barras recebem a promessa e mostram o valor quando ele chega. Uma falha aqui não derruba a tela.
  const name = personName().catch(() => "");
  const unread = unreadNotifications().catch(() => 0);
  return (
    <NavigationProvider>
      <AppFrame
        sidebar={<Sidebar name={name} logout={logoutAction} unread={unread} />}
        messages={
          <Suspense fallback={null}>
            <FlashMessages />
          </Suspense>
        }
        bottom={
          <>
            <Suspense fallback={null}>
              <AssistantButton />
            </Suspense>
            <BottomNav logout={logoutAction} unread={unread} />
          </>
        }
      >
        <Suspense fallback={<WaitingScreen />}>
          <SignedIn>
            <ScreenSwap>{children}</ScreenSwap>
          </SignedIn>
        </Suspense>
      </AppFrame>
      <Suspense fallback={null}>
        <DevicePush />
      </Suspense>
      <OfflineSync />
      <ResumeRefresh />
    </NavigationProvider>
  );
}
