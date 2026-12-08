import { CalendarClock, CalendarDays, Download, Link2, LogOut, MonitorSmartphone, ShieldCheck, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { getSession } from "@/lib/auth/session";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import { notificationLog, sessions } from "@/lib/db/schema";
import { and, desc, eq, gt } from "drizzle-orm";
import { countSubscriptions, vapidPublicKey } from "@/lib/push";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { assistantMode } from "@/lib/ai/engine";
import { aiConfig, cronSecret } from "@/lib/env";
import { clearAssistantHistory } from "../assistente/actions";
import { disconnectGoogleAction, revokeOtherSessions, revokeSession, revokeShareLink, testAiConnection } from "./actions";
import { ShareLinkCreator } from "./_components/share-link-creator";
import { PushControl } from "./_components/push-control";
import { AssistantForm, BasicsForm, DeleteAccountForm, FoodForm, GoogleForm, NotificationPrefsForm, PasswordForm, PreparationForm, RoutineForm } from "./_components/settings-forms";
import { getGoogleAccount, googleAvailable } from "@/lib/google";
import { listActiveShareLinks, MAX_ACTIVE_LINKS } from "@/lib/share-links";

export const metadata: Metadata = { title: "Ajustes" };

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-fg">{title}</h2>
        {description && <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>}
        <div className="mt-5">{children}</div>
      </Card>
    </section>
  );
}

/** Descrição curta do aparelho a partir do user-agent (só para reconhecer as sessões). */
function deviceName(ua: string | null): string {
  if (!ua) return "Aparelho desconhecido";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Outro sistema";
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/i.test(ua) ? "Samsung Internet" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${browser} · ${os}`;
}

const NAV = [
  ["perfil", "Perfil"],
  ["preparacao", "Preparação"],
  ["rotina", "Rotina"],
  ["alimentacao", "Alimentação"],
  ["notificacoes", "Notificações"],
  ["integracoes", "Integrações"],
  ["instrutor", "Instrutor"],
  ["assistente", "Assistente"],
  ["seguranca", "Segurança"],
  ["dados", "Seus dados"],
  ["sobre", "Sobre"],
] as const;

const GOOGLE_STATUS: Record<string, { tone: "ok" | "warn"; text: string }> = {
  conectado: { tone: "ok", text: "Google Agenda conectado." },
  cancelado: { tone: "warn", text: "Conexão cancelada no Google." },
  sem_permissao: { tone: "warn", text: "O Google não liberou acesso contínuo. Tente conectar de novo e aceite todas as permissões." },
  erro: { tone: "warn", text: "Não foi possível conectar ao Google. Tente novamente." },
  indisponivel: { tone: "warn", text: "A integração com o Google ainda não foi configurada no servidor." },
};

export default async function SettingsPage({ searchParams }: PageProps<"/ajustes">) {
  const sp = await searchParams;
  const googleStatus = typeof sp.google === "string" ? GOOGLE_STATUS[sp.google] : undefined;
  const { user, profile } = await getContext();
  const current = await getSession();
  const devices = await db
    .select({ id: sessions.id, userAgent: sessions.userAgent, lastSeenAt: sessions.lastSeenAt, createdAt: sessions.createdAt })
    .from(sessions)
    .where(and(eq(sessions.userId, user.id), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.lastSeenAt));
  const when = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: profile.timezone });
  const [deviceCount, [lastReminder], google, links] = await Promise.all([
    countSubscriptions(user.id),
    db.select({ sentAt: notificationLog.sentAt }).from(notificationLog).where(eq(notificationLog.userId, user.id)).orderBy(desc(notificationLog.sentAt)).limit(1),
    getGoogleAccount(user.id),
    listActiveShareLinks(user.id),
  ]);
  const dateOnly = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: profile.timezone });
  const publicKey = vapidPublicKey();
  const schedulerReady = Boolean(cronSecret());

  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Configurações" title="Ajustes" subtitle="Seu perfil, rotina, preferências e segurança da conta." />

      <nav aria-label="Seções dos ajustes" className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {NAV.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg">
            {label}
          </a>
        ))}
      </nav>

      <div className="space-y-4">
        <Section id="perfil" title="Perfil">
          <BasicsForm defaults={{ name: user.name, email: user.email, club: profile.club, coachName: profile.coachName, diveEvents: profile.diveEvents, timezone: profile.timezone }} />
        </Section>

        <Section id="preparacao" title="Preparação e contagem regressiva" description="O painel mostra o dia da preparação e quanto falta para o retorno.">
          <PreparationForm defaults={{ prepStartDate: profile.prepStartDate, returnDate: profile.returnDate, returnTime: profile.returnTime, returnLabel: profile.returnLabel }} />
        </Section>

        <Section id="rotina" title="Rotina" description="Horários usados na agenda, nas sugestões de refeição e nos lembretes.">
          <RoutineForm defaults={{ wakeTime: profile.wakeTime, sleepTime: profile.sleepTime, gymDays: profile.gymDays, gymTime: profile.gymTime, gymDurationMin: profile.gymDurationMin, mealTimes: profile.mealTimes }} />
        </Section>

        <Section id="alimentacao" title="Alimentação e hidratação" description="O app prioriza comida suficiente, variada e prática para quem treina e está em crescimento. Não há contagem de calorias, dietas restritivas ou metas de peso.">
          <FoodForm defaults={{ dietaryPattern: profile.dietaryPattern, allergies: profile.allergies, dislikes: profile.dislikes, likes: profile.likes, hydrationGoalMl: profile.hydrationGoalMl }} />
        </Section>

        <Section id="notificacoes" title="Notificações e lembretes" description="Lembretes no celular mesmo com o app fechado: refeições, academia, compromissos, tarefas, água e sono.">
          <PushControl publicKey={publicKey} deviceCount={deviceCount} />
          {publicKey && (
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-dim">
              <CalendarClock className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {schedulerReady
                  ? lastReminder
                    ? `Último lembrete enviado em ${when.format(lastReminder.sentAt)}.`
                    : "Nenhum lembrete enviado ainda. Eles saem no horário de cada item do seu dia (o agendador externo precisa chamar o app a cada 5 minutos; veja o README)."
                  : "Os lembretes ainda não estão agendados: defina CRON_SECRET na Vercel e configure o agendador externo (passo a passo no README). Sem o CRON_SECRET, nenhum lembrete é enviado."}
              </span>
            </p>
          )}
          <div className="mt-6 border-t border-line pt-5">
            <h3 className="mb-3 text-[15px] font-semibold text-fg">O que lembrar</h3>
            <NotificationPrefsForm prefs={{ ...DEFAULT_NOTIFICATION_PREFS, ...profile.notificationPrefs }} />
          </div>
        </Section>

        <Section id="integracoes" title="Integrações · Google Agenda" description="Opcional. Veja seus eventos do Google dentro do app e envie compromissos do app para o Google Agenda.">
          {googleStatus && (
            <p className={googleStatus.tone === "ok" ? "mb-4 rounded-2xl border border-ok/30 bg-ok/10 px-4 py-3 text-sm text-ok" : "mb-4 rounded-2xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn"} role="status">
              {googleStatus.text}
            </p>
          )}
          {google ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4">
                <CalendarDays className="mt-0.5 size-4 shrink-0 text-ok" />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-fg">Conectado{google.email ? ` como ${google.email}` : ""}</p>
                  <p className="mt-0.5 text-muted">Desde {dateOnly.format(google.connectedAt)}. Para enviar um compromisso ao Google, ative “Enviar para o Google Agenda” ao criá-lo.</p>
                  {google.lastError && (
                    <p className="mt-2 flex items-start gap-1.5 text-warn">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {google.lastError}
                    </p>
                  )}
                </div>
              </div>
              <GoogleForm showEvents={google.showEvents} />
              <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                {google.lastError && googleAvailable() && (
                  <a href="/api/google/connect" className={buttonClasses("secondary", "sm")}>
                    Conectar de novo
                  </a>
                )}
                <ConfirmButton action={disconnectGoogleAction} variant="outline" confirmLabel="Desconectar?">
                  Desconectar Google Agenda
                </ConfirmButton>
              </div>
            </div>
          ) : googleAvailable() ? (
            <div className="space-y-3">
              <a href="/api/google/connect" className={buttonClasses("secondary")}>
                <CalendarDays className="size-4" /> Conectar Google Agenda
              </a>
              <p className="text-xs leading-relaxed text-dim">O app pede acesso só aos eventos da agenda. Os tokens ficam cifrados no banco e você pode desconectar quando quiser.</p>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-sm">
              <CalendarDays className="mt-0.5 size-4 shrink-0 text-muted" />
              <div className="min-w-0">
                <p className="font-semibold text-fg">Não configurado no servidor</p>
                <p className="mt-0.5 leading-relaxed text-muted">
                  Para ativar, crie um cliente OAuth no Google Cloud e cadastre <code className="rounded bg-surface-3 px-1 text-fg">GOOGLE_CLIENT_ID</code>, <code className="rounded bg-surface-3 px-1 text-fg">GOOGLE_CLIENT_SECRET</code> e <code className="rounded bg-surface-3 px-1 text-fg">APP_URL</code> na Vercel (passo a passo no README). O app funciona normalmente sem isso.
                </p>
              </div>
            </div>
          )}
        </Section>

        <Section id="instrutor" title="Acesso do instrutor" description="Gere um link para o instrutor da academia ver e ajustar suas fichas de treino, sem precisar de conta. Ele vê apenas fichas e histórico de treinos — nada de alimentação, agenda, sono ou conversas.">
          {links.length > 0 && (
            <ul className="mb-5 divide-y divide-line rounded-2xl border border-line">
              {links.map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-4 py-3">
                  <Link2 className="size-4 shrink-0 text-accent-bright" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{l.label}</p>
                    <p className="text-xs text-dim">
                      Válido até {dateOnly.format(l.expiresAt)} · {l.lastUsedAt ? `último acesso ${when.format(l.lastUsedAt)}` : "ainda não acessado"}
                    </p>
                  </div>
                  <ConfirmButton action={revokeShareLink.bind(null, l.id)} size="sm" confirmLabel="Revogar?">
                    Revogar
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
          <ShareLinkCreator disabled={links.length >= MAX_ACTIVE_LINKS} />
          {links.length >= MAX_ACTIVE_LINKS && <p className="mt-2 text-xs text-warn">Limite de {MAX_ACTIVE_LINKS} links ativos. Revogue um para criar outro.</p>}
        </Section>

        <Section id="assistente" title="Assistente" description="O assistente responde com os seus dados do app e só cria ou altera algo depois que você confirma.">
          {(() => {
            const mode = assistantMode(profile);
            const config = aiConfig();
            return (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4">
                  <span className={mode.mode === "ia" ? "mt-1 size-2.5 shrink-0 rounded-full bg-ok" : "mt-1 size-2.5 shrink-0 rounded-full bg-warn"} />
                  <div className="min-w-0 text-sm">
                    {mode.mode === "ia" ? (
                      <>
                        <p className="font-semibold text-fg">IA conectada</p>
                        <p className="mt-0.5 text-muted">
                          Provedor: {mode.provider === "anthropic" ? "Anthropic (Claude)" : "compatível com OpenAI"} · modelo {mode.model}
                          {config?.provider === "anthropic" ? ` · esforço ${config.effort}` : ""}
                        </p>
                      </>
                    ) : mode.reason === "desativado" ? (
                      <>
                        <p className="font-semibold text-fg">IA desativada por você</p>
                        <p className="mt-0.5 text-muted">O assistente responde no modo básico, sem enviar dados para fora.</p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold text-fg">Modo básico (sem chave de IA)</p>
                        <p className="mt-0.5 leading-relaxed text-muted">
                          O assistente já responde às perguntas principais com regras do app (refeição do momento, receitas com o que você tem, treino, agenda, organização do dia, resumo da semana) e cria tarefas e compromissos com confirmação. Para conversar livremente e gerar receitas novas, configure a variável <code className="rounded bg-surface-3 px-1 text-fg">AI_API_KEY</code> no servidor (passo a passo no README).
                        </p>
                      </>
                    )}
                  </div>
                </div>
                <AssistantForm aiEnabled={profile.aiEnabled} configured={Boolean(config)} />
                <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                  {config && (
                    <ActionButton action={testAiConnection} variant="outline">
                      <Sparkles className="size-3.5" /> Testar conexão
                    </ActionButton>
                  )}
                  <ConfirmButton action={clearAssistantHistory} variant="outline" confirmLabel="Apagar tudo?">
                    <Trash2 className="size-3.5" /> Apagar histórico de conversas
                  </ConfirmButton>
                </div>
              </div>
            );
          })()}
        </Section>

        <Section id="seguranca" title="Segurança">
          <PasswordForm />
          <div className="mt-8 border-t border-line pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
                <MonitorSmartphone className="size-4 text-accent-bright" /> Aparelhos conectados
              </h3>
              {devices.length > 1 && (
                <ActionButton action={revokeOtherSessions} variant="ghost" size="sm">
                  Desconectar os outros
                </ActionButton>
              )}
            </div>
            <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
              {devices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
                      {deviceName(d.userAgent)}
                      {d.id === current?.sessionId && <Badge tone="ok">Este aparelho</Badge>}
                    </p>
                    <p className="text-xs text-dim">
                      Último acesso {when.format(d.lastSeenAt)} · entrou em {when.format(d.createdAt)}
                    </p>
                  </div>
                  {d.id !== current?.sessionId && (
                    <ConfirmButton action={revokeSession.bind(null, d.id)} size="sm" confirmLabel="Desconectar?">
                      Desconectar
                    </ConfirmButton>
                  )}
                </li>
              ))}
            </ul>
            <form action={logoutAction} className="mt-4">
              <Button type="submit" variant="secondary">
                <LogOut className="size-4" /> Sair deste aparelho
              </Button>
            </form>
          </div>
        </Section>

        <Section id="dados" title="Seus dados" description="Os dados ficam no seu banco de dados, protegidos por senha. Você pode levar tudo com você ou apagar a conta quando quiser.">
          <a href="/api/export" className={buttonClasses("secondary")} download>
            <Download className="size-4" /> Baixar meus dados (JSON)
          </a>
          <details className="group mt-6 rounded-2xl border border-danger/30 bg-danger/5">
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-danger marker:content-none">Excluir conta</summary>
            <div className="border-t border-danger/20 px-4 pb-4 pt-3">
              <DeleteAccountForm />
            </div>
          </details>
        </Section>

        <Section id="sobre" title="Sobre o PROJECT 2027">
          <ul className="space-y-3 text-sm leading-relaxed text-muted">
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent-bright" />
              <span>
                O app organiza a rotina e registra a evolução, mas <strong className="text-fg">não substitui</strong> técnico, preparador físico, nutricionista, médico ou fisioterapeuta. Treinos de força devem ter supervisão profissional.
              </span>
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent-bright" />
              <span>A alimentação é pensada para um atleta adolescente: refeições suficientes e variadas, sem dietas, jejum, contagem de calorias ou metas de emagrecimento.</span>
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent-bright" />
              <span>Índices, graus de dificuldade e notas são sempre os que você cadastra a partir de fontes oficiais — o app não inventa números.</span>
            </li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
