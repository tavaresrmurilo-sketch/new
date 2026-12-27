import { BellRing, Brain, CalendarClock, ChevronRight, Clock, Download, EyeOff, Flag, HeartHandshake, Info, LifeBuoy, Link2, LogOut, MonitorSmartphone, Palette, ShieldCheck, Sparkles, Target, Trash2, TriangleAlert, UserRound } from "lucide-react";
import type { Metadata } from "next";
import { logoutAction } from "@/app/(auth)/logout-action";
import { LogoutForm } from "@/components/shell/logout-form";
import { SectionTop } from "@/components/shell/section-top";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses, LinkButton } from "@/components/ui/button";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import Link from "@/components/ui/link";
import { AppleIcon, CalendarIcon } from "@/components/ui/symbols";
import { needsEmailCode, RECENT_LOGIN_MINUTES } from "@/lib/auth/identity";
import { getSession, liveSession } from "@/lib/auth/session";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import { notificationLog, oauthAccounts, sessions, users } from "@/lib/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { bodyOf } from "@/lib/health-numbers";
import { countSubscriptions, vapidPublicKey } from "@/lib/push";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { currentTheme } from "@/lib/theme-cookie";
import { assistantMode, PROVIDER_LABEL } from "@/lib/ai/mode";
import { quotaResetLabel, quotaToday } from "@/lib/ai/quota";
import { aiConfig, aiPaidTier, appVersion, cronSecret, RELEASE } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { planMatrix, planStatus, premiumRedemptionsEnabled, TRIAL_DAYS } from "@/lib/monetization";
import { ENTITLEMENT_LABEL, PREMIUM_PRICE_LABEL } from "@/lib/plans";
import { clearAssistantHistory, clearAssistantMemories, deleteAssistantMemory } from "../assistente/actions";
import { getMemories, MAX_MEMORIES } from "@/lib/ai/memory";
import { disconnectGoogleAction, inviteGuardianToPanel, logoutEverywhere, revokeOtherSessions, revokeSession, revokeShareLink, startPremiumTrial, testAiConnection, unlinkGoogleLogin } from "./actions";
import { resendVerificationEmail } from "./email-actions";
import { Section, SettingsSections, type SettingsGroup } from "./_components/settings-sections";
import { ShareLinkCreator } from "./_components/share-link-creator";
import { PushControl } from "./_components/push-control";
import {
  AssistantForm,
  BasicsForm,
  CouponRedeemForm,
  FoodForm,
  GoalsForm,
  GoogleForm,
  GuardianEmailForm,
  MilestoneForm,
  NotificationPrefsForm,
  RoutineForm,
  ThemeForm,
} from "./_components/settings-forms";
import { DeleteAccountForm, PasswordForm } from "./_components/security-forms";
import { googleLoginAvailable } from "@/lib/auth/google-login";
import { emailAvailable } from "@/lib/email/send";
import { ADULT_AGE } from "@/lib/profile-options";
import { getGoogleAccount, googleAvailable } from "@/lib/google";
import { listActiveShareLinks, MAX_ACTIVE_LINKS } from "@/lib/share-links";
import { formatMinutes, maskGuardianEmail, MAX_GUARDIANS } from "@/lib/family/rules";
import { FAMILY_EVENT_LABEL, familyEventDetail, guardianLinkCount, teenFamilyView } from "@/lib/family/service";
import { pick } from "@/lib/validation";

export const metadata: Metadata = { title: "Ajustes" };

/** Descrição curta do aparelho a partir do user-agent (só para reconhecer as sessões). */
function deviceName(ua: string | null): string {
  if (!ua) return "Aparelho desconhecido";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Outro sistema";
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/i.test(ua) ? "Samsung Internet" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${browser} · ${os}`;
}

type SectionLink = SettingsGroup["items"][number];

/** Índice dos ajustes: o que existe em cada seção, na ordem em que aparecem. */
const YOU: SectionLink[] = [
  { id: "perfil", label: "Perfil", text: "Nome, nascimento, peso, altura e fuso horário", icon: <UserRound /> },
  { id: "aparencia", label: "Aparência", text: "Tema claro, escuro ou automático", icon: <Palette /> },
  { id: "objetivos", label: "Objetivos", text: "O que você busca, nível, local e equipamentos", icon: <Target /> },
  { id: "rotina", label: "Rotina", text: "Dias e horários de treino, sono e refeições", icon: <Clock /> },
  { id: "alimentacao", label: "Alimentação", text: "Padrão alimentar, alergias e preferências", icon: <AppleIcon /> },
  { id: "marco", label: "Marco pessoal", text: "Contagem regressiva para uma data sua", icon: <Flag /> },
];
const APP: SectionLink[] = [
  { id: "notificacoes", label: "Lembretes", text: "Notificações, horários e tipos de aviso", icon: <BellRing /> },
  { id: "integracoes", label: "Integrações", text: "Google Agenda e o que depende de app nativo", icon: <CalendarIcon /> },
  { id: "profissional", label: "Profissional", text: "Link para o seu personal ajustar as fichas", icon: <Link2 /> },
  { id: "assistente", label: "Assistente", text: "Memória, respostas e privacidade", icon: <Brain /> },
];
const ACCOUNT: SectionLink[] = [
  { id: "seguranca", label: "Segurança", text: "Senha, aparelhos conectados e sair", icon: <ShieldCheck /> },
  { id: "dados", label: "Seus dados", text: "Baixar uma cópia ou excluir a conta", icon: <Download /> },
  { id: "sobre", label: "Sobre", text: "Versão, termos, privacidade e contato", icon: <Info /> },
];

/** Aviso sobre o tratamento de dados pelo provedor de IA (Cloudflare; Google Gemini no plano gratuito). */
function aiProviderNote(config: ReturnType<typeof aiConfig>): string | null {
  if (!config) return null;
  if (config.provider === "cloudflare") {
    return "Provedor atual: Cloudflare Workers AI, com o modelo Gemma 4 (do Google) rodando na infraestrutura da Cloudflare. Segundo a Cloudflare, o conteúdo é processado só para gerar a resposta, não fica guardado depois e não é usado para treinar modelos; o processamento pode acontecer fora do Brasil. O app não envia seu nome, e-mail nem data de nascimento, e troca por marcadores telefones, e-mails e documentos escritos no chat antes do envio. Há um limite diário de uso: quando ele acaba, o modo básico continua funcionando.";
  }
  const gemini = config.provider === "openai" && (config.baseUrl ?? "").includes("generativelanguage.googleapis.com");
  const provider = gemini ? "Google Gemini" : config.provider === "anthropic" ? "Anthropic (Claude)" : "o provedor configurado";
  if (gemini && !aiPaidTier()) {
    return `Provedor atual: ${provider}, no plano gratuito. Nesse plano, o Google pode usar o conteúdo enviado para melhorar os próprios serviços, inclusive com revisão humana. Por isso o app não envia seu nome nem seu e-mail. Não escreva no chat dados que você não queira compartilhar.`;
  }
  return `Provedor atual: ${provider}. O conteúdo é processado conforme os termos do provedor; o app não envia seu nome nem seu e-mail.`;
}

/** O que exige um app nativo (App Store / Google Play), dito com clareza, e o que já funciona no app web. */
const NATIVE_INTEGRATIONS: Array<{ name: string; available: boolean; text: string }> = [
  {
    name: "Apple Saúde (iPhone)",
    available: false,
    text: "O acesso ao Apple Saúde (HealthKit) só é liberado pela Apple para apps nativos de iPhone. Enquanto isso, registre treinos, sono e água aqui no app.",
  },
  {
    name: "Health Connect (Android)",
    available: false,
    text: "O Health Connect só pode ser lido por apps Android instalados pelo Google Play, com permissão do usuário. Não há acesso a partir do navegador.",
  },
  {
    name: "Relógios (Apple Watch, Wear OS, Garmin e outros)",
    available: false,
    text: "Os dados dos relógios chegam por meio do Apple Saúde, do Health Connect ou de APIs dos fabricantes — todos exigem app nativo ou parceria. As notificações do app aparecem no relógio quando ele espelha as notificações do celular.",
  },
  {
    name: "Widgets na tela inicial",
    available: false,
    text: "Widgets exigem app nativo. No Android, toque e segure o ícone do app instalado para abrir atalhos (Treino, Água, Alimentação e Assistente).",
  },
  {
    name: "Uso sem internet",
    available: true,
    text: "Sem conexão, a tela aberta continua funcionando: o que você registrar (como as séries do treino) fica aguardando e é enviado quando a internet volta, enquanto o app estiver aberto. A água registrada offline fica guardada no aparelho mesmo se você fechar o app. Telas ainda não abertas precisam de conexão.",
  },
];

const GOOGLE_STATUS: Record<string, { tone: "ok" | "warn"; text: string }> = {
  conectado: { tone: "ok", text: "Google Agenda conectado." },
  cancelado: { tone: "warn", text: "Conexão cancelada no Google." },
  sem_permissao: { tone: "warn", text: "O Google não liberou acesso contínuo. Tente conectar de novo e aceite todas as permissões." },
  sem_agenda: {
    tone: "warn",
    text: "A permissão da agenda ficou desmarcada na tela do Google, então nada foi conectado. Toque em “Conectar Google Agenda” e marque a permissão de ver e editar eventos.",
  },
  configuracao: { tone: "warn", text: "A integração com o Google está com a configuração incorreta no servidor. Avise o responsável pelo app." },
  erro: { tone: "warn", text: "Não foi possível conectar ao Google. Tente novamente." },
  indisponivel: { tone: "warn", text: "A integração com o Google ainda não foi configurada no servidor." },
  responsavel: { tone: "warn", text: "Conectar o Google Agenda precisa da autorização do seu responsável, no painel da família." },
};

export default async function SettingsPage({ searchParams }: PageProps<"/ajustes">) {
  const sp = await searchParams;
  const googleStatus = pick(GOOGLE_STATUS, sp.google);
  const googleLoginStatus =
    sp.google_login === "vinculado"
      ? { tone: "ok" as const, text: "Conta Google vinculada. Agora você pode entrar com o Google." }
      : sp.google_login === "em_uso"
        ? { tone: "warn" as const, text: "Esta conta Google já está vinculada a outra conta do PROJECT 2027." }
        : sp.google_login === "confirmar"
          ? { tone: "warn" as const, text: `Para vincular um Google com outro e-mail, confirme que é você: saia, entre de novo e vincule em até ${RECENT_LOGIN_MINUTES} minutos.` }
          : undefined;
  const { user, profile, age, today } = await getContext();
  const aiMode = await assistantMode(profile, age);
  const aiCfg = aiConfig();
  const aiQuota = aiMode.mode === "ia" && aiCfg?.provider === "cloudflare" ? await quotaToday(user.id) : null;
  const current = await getSession();
  const needsCode = current !== null && needsEmailCode(current) && emailAvailable();
  const devices = await db
    .select({ id: sessions.id, userAgent: sessions.userAgent, lastSeenAt: sessions.lastSeenAt, createdAt: sessions.createdAt, method: sessions.method })
    .from(sessions)
    .where(and(eq(sessions.userId, user.id), liveSession()))
    .orderBy(desc(sessions.lastSeenAt));
  const when = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: profile.timezone });
  // Vitrine por padrão; teste e cupom dependem de uma autorização independente.
  const planInfo = (await isEnabled("monetizacao"))
    ? await Promise.all([planStatus(user.id), planMatrix(), premiumRedemptionsEnabled()]).then(([status, matrix, activations]) => ({ status, free: [...matrix.free], premiumOnly: [...matrix.premium].filter((e) => !matrix.free.has(e)), activations }))
    : null;
  const [deviceCount, [lastReminder], google, links, [account], linkedLogins, memories] = await Promise.all([
    countSubscriptions(user.id),
    db
      .select({ sentAt: notificationLog.sentAt })
      .from(notificationLog)
      .where(and(eq(notificationLog.userId, user.id), eq(notificationLog.status, "enviado")))
      .orderBy(desc(notificationLog.sentAt))
      .limit(1),
    getGoogleAccount(user.id),
    listActiveShareLinks(user.id),
    db.select({ guardianEmail: users.guardianEmail, guardianConfirmedAt: users.guardianConfirmedAt, emailVerifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, user.id)).limit(1),
    db.select({ provider: oauthAccounts.provider, email: oauthAccounts.email, createdAt: oauthAccounts.createdAt }).from(oauthAccounts).where(eq(oauthAccounts.userId, user.id)),
    getMemories(user.id),
  ]);
  const mailOn = emailAvailable();
  const googleLink = linkedLogins.find((l) => l.provider === "google");
  const minor = age !== null && age < ADULT_AGE;
  const dateOnly = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: profile.timezone });
  // Família: o adolescente vê quem acompanha e tudo o que o responsável vê e muda; adultos que
  // acompanham alguém ganham um atalho para o painel.
  const family = minor ? await teenFamilyView(user.id) : null;
  const followed = minor ? 0 : await guardianLinkCount(user.id);
  const groups: SettingsGroup[] = [
    {
      label: "Você",
      items: family || followed > 0 ? [YOU[0]!, { id: "familia", label: "Família", text: family ? "Quem acompanha sua conta e o que está liberado" : "Contas de adolescentes que você acompanha", icon: <HeartHandshake /> }, ...YOU.slice(1)] : YOU,
    },
    { label: "App", items: APP },
    {
      label: "Conta",
      items: planInfo ? [ACCOUNT[0]!, { id: "plano", label: "Seu plano", text: "Free e Premium, sem cobrança", icon: <Sparkles /> }, ...ACCOUNT.slice(1)] : ACCOUNT,
    },
  ];
  const publicKey = vapidPublicKey();
  const schedulerReady = Boolean(cronSecret());

  return (
    <div className="max-w-3xl">
      {googleLoginStatus && (
        <p className="mb-5 rounded-2xl border border-line bg-surface px-4 py-3 text-sm" role="status">
          <Badge tone={googleLoginStatus.tone}>{googleLoginStatus.tone === "ok" ? "Pronto" : "Atenção"}</Badge> <span className="ml-1 text-muted">{googleLoginStatus.text}</span>
        </p>
      )}
      <SettingsSections
        groups={groups}
        intro={
          <>
            <SectionTop path="/ajustes" />
            <Link
              href="/personalizar"
              className="mb-5 flex items-center gap-3 rounded-2xl border border-accent-line bg-accent-soft/40 px-4 py-3 text-sm transition-colors hover:border-accent"
            >
              <Sparkles className="size-4 shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1 text-fg">
                <strong className="font-semibold">Personalizar em 1 minuto</strong>
                <span className="block text-xs text-muted">Objetivos, atividade, rotina e alimentação num passo a passo. Opcional.</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-dim" aria-hidden />
            </Link>
          </>
        }
      >
        <Section id="perfil" title="Perfil">
          <BasicsForm defaults={{ name: user.name, email: user.email, birthDate: user.birthDate, timezone: profile.timezone, ...bodyOf(user.id, profile) }} minor={minor} />
          {(mailOn || account?.emailVerifiedAt) && (
            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-4">
              {account?.emailVerifiedAt ? (
                <Badge tone="ok">
                  <ShieldCheck className="size-3.5" /> E-mail confirmado em {dateOnly.format(account.emailVerifiedAt)}
                </Badge>
              ) : (
                <>
                  <Badge tone="warn">E-mail não confirmado</Badge>
                  <ActionButton action={resendVerificationEmail} variant="secondary" size="sm">
                    Enviar link de confirmação
                  </ActionButton>
                </>
              )}
            </div>
          )}
          {minor && (
            <div id="responsavel" className="mt-6 border-t border-line pt-4">
              <h3 className="text-[15px] font-semibold text-fg">Autorização do responsável</h3>
              {account?.guardianConfirmedAt ? (
                <p className="mt-2 text-sm text-muted">
                  <Badge tone="ok">Confirmada em {dateOnly.format(account.guardianConfirmedAt)}</Badge>
                </p>
              ) : mailOn ? (
                <div className="mt-2 space-y-3">
                  <p className="text-sm leading-relaxed text-muted">
                    {account?.guardianEmail ? "Aguardando a confirmação da pessoa responsável pelo link enviado por e-mail." : "Informe o e-mail do seu pai, mãe ou responsável para confirmar a autorização."}
                  </p>
                  <GuardianEmailForm current={account?.guardianEmail ?? null} />
                </div>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-muted">Você declarou no cadastro que seu responsável está ciente e de acordo com o uso do app.</p>
              )}
            </div>
          )}
        </Section>

        {family && (
          <Section id="familia" title="Família" description="Pelo painel da família, seu responsável acompanha a segurança da sua conta. Aqui você vê tudo o que ele pode ver e mudar.">
            {user.deletionScheduledFor && (
              <div className="mb-5 flex gap-3 rounded-2xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-fg" role="status">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                <p>
                  Seu responsável pediu a exclusão da conta. Ela e todos os dados serão apagados em <strong>{when.format(user.deletionScheduledFor)}</strong>. Até lá, você pode baixar seus dados em{" "}
                  <a href="#dados" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
                    Seus dados
                  </a>
                  . Se achar que é um engano, converse com ele: o pedido pode ser cancelado no painel.
                </p>
              </div>
            )}
            <h3 className="text-[15px] font-semibold text-fg">Quem acompanha</h3>
            {family.guardians.length === 0 ? (
              <p className="mt-2 text-sm leading-relaxed text-muted">Ninguém ainda. Com o convite, seu responsável cria um acesso próprio ao painel (sem ver o que é seu).</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {family.guardians.map((g) => (
                  <li key={g.linkId} className="flex flex-wrap items-center gap-2 text-sm">
                    <HeartHandshake className="size-4 shrink-0 text-accent" aria-hidden />
                    <span className="font-medium text-fg">{g.name}</span>
                    <span className="text-xs text-dim">
                      {g.email} · desde {dateOnly.format(g.since)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {family.guardians.length > 0 && family.guardians.length < MAX_GUARDIANS && (
              <p className="mt-2 text-xs leading-relaxed text-dim">Para incluir outro responsável, quem já acompanha pode convidar pelo painel da família.</p>
            )}
            {family.guardians.length === 0 &&
              (account?.guardianEmail && mailOn ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <ActionButton action={inviteGuardianToPanel} variant="secondary" size="sm">
                    Convidar responsável para o painel
                  </ActionButton>
                  <span className="text-xs text-dim">O convite vai para {maskGuardianEmail(account.guardianEmail)}.</span>
                </div>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-dim">Para convidar, é preciso ter o e-mail do responsável na conta (Perfil › Autorização do responsável) e o envio de e-mails ativo.</p>
              ))}

            <div className="mt-6 border-t border-line pt-4">
              <h3 className="text-[15px] font-semibold text-fg">Permissões aplicadas agora</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {(
                  [
                    ["Compartilhar fichas com profissionais", family.controls.allowProfessionals],
                    ["Conectar o Google Agenda", family.controls.allowGoogleCalendar],
                    ["Teste do Premium e cupons", family.controls.allowPurchases],
                  ] as const
                ).map(([label, on]) => (
                  <li key={label} className="flex items-center justify-between gap-3">
                    <span className="text-fg">{label}</span>
                    <Badge tone={on ? "ok" : "neutral"}>{on ? "Liberado" : "Precisa de autorização"}</Badge>
                  </li>
                ))}
                <li className="flex items-center justify-between gap-3">
                  <span className="text-fg">Aviso de tempo de uso</span>
                  <Badge>{family.controls.dailyLimitMin ? `${formatMinutes(family.controls.dailyLimitMin)} por dia` : "Sem aviso"}</Badge>
                </li>
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-dim">
                Sempre ligadas para menores de 18 anos: assistente no modo básico (sem IA externa), nada de metas de emagrecimento ou dietas restritivas, programa de convites desligado e nenhum anúncio.
              </p>
            </div>

            <div className="mt-6 border-t border-line pt-4">
              <h3 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
                <EyeOff className="size-4 text-accent" aria-hidden /> O que o responsável vê
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                As permissões acima, as integrações, os links de profissionais, o tempo total de uso por dia (hoje: {formatMinutes(family.todayMinutes)}) e o histórico abaixo.{" "}
                <strong className="text-fg">Não vê</strong> conversas com o assistente, diário, refeições, treinos, sono, peso, anotações nem lembretes.
              </p>
            </div>

            {family.events.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <h3 className="text-[15px] font-semibold text-fg">Histórico recente</h3>
                <ul className="mt-2 divide-y divide-line">
                  {family.events.map((e) => {
                    const detail = familyEventDetail(e.action, e.details);
                    return (
                      <li key={e.id} className="py-2 text-sm">
                        <p className="text-fg">
                          {FAMILY_EVENT_LABEL[e.action] ?? e.action}
                          {detail && <span className="text-muted"> · {detail}</span>}
                        </p>
                        <p className="text-xs text-dim">
                          {e.actor} · {when.format(e.createdAt)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <p className="mt-5 text-xs leading-relaxed text-dim">
              Se algo no acompanhamento te deixar desconfortável ou inseguro, fale com a gente em{" "}
              <Link href="/ajuda/contato" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
                Ajuda › Falar com a equipe
              </Link>{" "}
              (há a opção Denúncia).
            </p>
          </Section>
        )}
        {!family && followed > 0 && (
          <Section id="familia" title="Painel da família" description={`Você acompanha ${followed === 1 ? "a conta de 1 adolescente" : `as contas de ${followed} adolescentes`}.`}>
            <LinkButton href="/familia" variant="secondary" size="sm">
              <HeartHandshake className="size-4" aria-hidden /> Abrir o painel da família
            </LinkButton>
          </Section>
        )}

        <Section id="aparencia" title="Aparência" description="Tema claro (padrão), escuro ou automático, conforme o aparelho.">
          <ThemeForm current={await currentTheme()} />
        </Section>

        <Section id="objetivos" title="Objetivos e atividade física" description="Personalizam o painel, as sugestões de refeição, os planos de treino e o assistente.">
          <GoalsForm
            age={age}
            defaults={{ goals: profile.goals, experienceLevel: profile.experienceLevel, trainingPlace: profile.trainingPlace, activities: profile.activities, limitations: profile.limitations?.open(user.id) ?? null, equipment: profile.equipment }}
          />
        </Section>

        <Section id="rotina" title="Rotina" description="Horários usados na agenda, nas sugestões de refeição e nos lembretes.">
          <RoutineForm defaults={{ wakeTime: profile.wakeTime, sleepTime: profile.sleepTime, gymDays: profile.gymDays, gymTime: profile.gymTime, gymDurationMin: profile.gymDurationMin, mealTimes: profile.mealTimes }} />
        </Section>

        <Section
          id="alimentacao"
          title="Alimentação e hidratação"
          description={
            age !== null && age < ADULT_AGE
              ? "Para a sua idade, o app prioriza comida suficiente, variada e prática para crescer com saúde. Não há contagem de calorias, dietas restritivas ou metas de peso."
              : "O app prioriza comida de verdade, variada e prática. Não há contagem de calorias nem dietas restritivas."
          }
        >
          <FoodForm defaults={{ dietaryPattern: profile.dietaryPattern, allergies: profile.allergies, dislikes: profile.dislikes, likes: profile.likes, hydrationGoalMl: profile.hydrationGoalMl }} />
        </Section>

        <Section id="marco" title="Marco pessoal" description="Opcional: uma data importante para você (uma prova, uma viagem, o fim do primeiro mês). O painel mostra a contagem regressiva.">
          <MilestoneForm today={today} defaults={{ returnDate: profile.returnDate, returnTime: profile.returnTime, returnLabel: profile.returnLabel }} />
        </Section>

        <Section id="notificacoes" title="Notificações e lembretes" description="Lembretes no celular mesmo com o app fechado: água, refeições, treino, alongamento, hábitos, compromissos e sono.">
          <PushControl publicKey={publicKey} deviceCount={deviceCount} />
          {publicKey && (
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-dim">
              <CalendarClock className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {schedulerReady
                  ? lastReminder
                    ? `Último lembrete enviado em ${when.format(lastReminder.sentAt)}.`
                    : "Nenhum lembrete enviado ainda. Eles saem no horário de cada item do seu dia (o app confere a cada 15 minutos)."
                  : "Os lembretes ainda não estão agendados: defina CRON_SECRET na Vercel e configure o agendador externo (passo a passo no README). Sem o CRON_SECRET, nenhum lembrete é enviado."}
              </span>
            </p>
          )}
          <Link
            href="/ajustes/lembretes"
            className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-3 transition-colors hover:border-line-strong"
          >
            <CalendarClock className="size-5 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-fg">Lembretes de hoje</span>
              <span className="block text-xs text-muted">Veja o que vai chegar e adie ou pule um lembrete só hoje.</span>
            </span>
            <ChevronRight className="size-4 text-dim" aria-hidden />
          </Link>
          <div className="mt-6 border-t border-line pt-4">
            <h3 className="mb-3 text-[15px] font-semibold text-fg">O que lembrar</h3>
            <NotificationPrefsForm prefs={{ ...DEFAULT_NOTIFICATION_PREFS, ...profile.notificationPrefs }} wakeTime={profile.wakeTime} />
          </div>
        </Section>

        <Section id="integracoes" title="Integrações · Google Agenda" description="Opcional. Veja seus eventos do Google dentro do app e envie compromissos do app para o Google Agenda.">
          {googleStatus && (
            <p className={googleStatus.tone === "ok" ? "mb-4 rounded-2xl border border-leaf-line bg-ok-soft px-4 py-3 text-sm text-ok" : "mb-4 rounded-2xl border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn"} role="status">
              {googleStatus.text}
            </p>
          )}
          {google ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4">
                <CalendarIcon className="mt-0.5 size-4 shrink-0 text-ok" />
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
          ) : googleAvailable() && family && !family.controls.allowGoogleCalendar ? (
            <p className="rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">
              Conectar o Google Agenda precisa da autorização do seu responsável, no painel da família (Ajustes › Família mostra como convidar).
            </p>
          ) : googleAvailable() ? (
            <div className="space-y-3">
              <a href="/api/google/connect" className={buttonClasses("secondary")}>
                <CalendarIcon className="size-4" /> Conectar Google Agenda
              </a>
              <p className="text-xs leading-relaxed text-dim">O app pede acesso só aos eventos da agenda. Os tokens ficam cifrados no banco e você pode desconectar quando quiser.</p>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-sm">
              <CalendarIcon className="mt-0.5 size-4 shrink-0 text-muted" />
              <div className="min-w-0">
                <p className="font-semibold text-fg">Não configurado no servidor</p>
                <p className="mt-0.5 leading-relaxed text-muted">
                  Para ativar, crie um cliente OAuth no Google Cloud e cadastre <code className="rounded bg-surface-3 px-1 text-fg">GOOGLE_CLIENT_ID</code>, <code className="rounded bg-surface-3 px-1 text-fg">GOOGLE_CLIENT_SECRET</code> e <code className="rounded bg-surface-3 px-1 text-fg">APP_URL</code> na Vercel (passo a passo no README). O app funciona normalmente sem isso.
                </p>
              </div>
            </div>
          )}
          <div id="outras-integracoes" className="mt-6 scroll-mt-24 border-t border-line pt-4">
            <h3 className="text-sm font-semibold text-fg">Saúde do celular, relógios e widgets</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              O PROJECT 2027 é um app web instalável. Algumas integrações só existem para apps baixados da App Store ou do Google Play, por isso ainda não estão
              disponíveis — nada aqui é simulado.
            </p>
            <ul className="mt-3 divide-y divide-line rounded-2xl border border-line text-sm">
              {NATIVE_INTEGRATIONS.map((item) => (
                <li key={item.name} className="flex items-start gap-3 px-4 py-3">
                  <Badge tone={item.available ? "ok" : "neutral"}>{item.available ? "Disponível" : "Requer app nativo"}</Badge>
                  <div className="min-w-0">
                    <p className="font-medium text-fg">{item.name}</p>
                    <p className="mt-0.5 leading-relaxed text-muted">{item.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        <Section id="profissional" title="Acesso do profissional" description="Gere um link para o seu personal trainer ou professor ver e ajustar suas fichas de treino, sem precisar de conta. Ele vê apenas o seu nome, as fichas e o histórico de treinos — nada de alimentação, agenda, sono ou conversas. As observações que você escreve ao concluir um treino também aparecem para ele; as de menores de 18 anos, não.">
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
          {family && !family.controls.allowProfessionals ? (
            <p className="rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">
              Criar links para profissionais precisa da autorização do seu responsável, no painel da família. Os links que já existem continuam valendo até serem revogados.
            </p>
          ) : (
            <ShareLinkCreator disabled={links.length >= MAX_ACTIVE_LINKS} />
          )}
          {links.length >= MAX_ACTIVE_LINKS && <p className="mt-2 text-xs text-warn">Limite de {MAX_ACTIVE_LINKS} links ativos. Revogue um para criar outro.</p>}
        </Section>

        <Section id="assistente" title="Assistente" description="O assistente responde com os seus dados do app e só cria ou altera algo depois que você confirma.">
          {(() => {
            const mode = aiMode;
            const config = aiCfg;
            return (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4">
                  <span className={mode.mode === "ia" ? "mt-1 size-2.5 shrink-0 rounded-full bg-ok" : "mt-1 size-2.5 shrink-0 rounded-full bg-warn"} />
                  <div className="min-w-0 text-sm">
                    {mode.mode === "ia" ? (
                      <>
                        <p className="font-semibold text-fg">IA conectada</p>
                        <p className="mt-0.5 text-muted">
                          Provedor: {PROVIDER_LABEL[mode.provider]} · modelo {mode.model}
                          {config?.provider === "anthropic" ? ` · esforço ${config.effort}` : ""}
                        </p>
                        {aiQuota?.user && (
                          <p className="mt-0.5 text-muted">
                            Uso de hoje: {Math.min(100, Math.round((aiQuota.user.used / aiQuota.user.limit) * 100))}% da sua cota diária (renova às {quotaResetLabel(profile.timezone)}).
                          </p>
                        )}
                      </>
                    ) : mode.reason === "nao_liberada" ? (
                      <>
                        <p className="font-semibold text-fg">Modo básico</p>
                        <p className="mt-0.5 leading-relaxed text-muted">
                          A IA externa ainda não foi liberada no app. O modo básico responde sobre refeições, receitas, treino, agenda, hidratação e organização do dia com os seus dados, sem enviar nada para fora.
                        </p>
                      </>
                    ) : mode.reason === "desativado" || mode.reason === "sem_consentimento" ? (
                      <>
                        <p className="font-semibold text-fg">{mode.reason === "desativado" ? "IA desativada por você" : "IA disponível, aguardando sua autorização"}</p>
                        <p className="mt-0.5 text-muted">O assistente responde no modo básico, sem enviar dados para fora.</p>
                      </>
                    ) : mode.reason === "idade" ? (
                      <>
                        <p className="font-semibold text-fg">Modo básico</p>
                        <p className="mt-0.5 leading-relaxed text-muted">
                          A IA externa fica disponível a partir de 18 anos. O modo básico responde sobre refeições, receitas, treino, agenda, hidratação e organização do dia com os seus dados, sem enviar nada para fora do app.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold text-fg">Modo básico (sem chave de IA)</p>
                        <p className="mt-0.5 leading-relaxed text-muted">
                          O assistente já responde às perguntas principais com regras do app (refeição do momento, receitas com o que você tem, treino, como fazer um exercício, agenda, organização do dia, resumo da semana) e, com a sua confirmação, cria tarefas, compromissos e fichas de treino, ajusta lembretes e dias de treino e guarda preferências. Para conversar livremente e gerar receitas novas, configure a variável <code className="rounded bg-surface-3 px-1 text-fg">AI_API_KEY</code> no servidor (passo a passo no README).
                        </p>
                      </>
                    )}
                  </div>
                </div>
                <AssistantForm
                  aiEnabled={profile.aiEnabled}
                  configured={Boolean(config) && !(mode.mode === "basico" && mode.reason === "nao_liberada")}
                  consented={Boolean(profile.aiConsentAt) && profile.aiConsentProvider === config?.provider}
                  adult={age !== null && age >= ADULT_AGE}
                  providerNote={mode.mode === "basico" && mode.reason === "nao_liberada" ? null : aiProviderNote(config)}
                />
                <div id="memoria" className="scroll-mt-24 border-t border-line pt-4">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
                    <Brain className="size-4 text-accent" /> Memória do assistente
                    <span className="text-xs font-normal text-dim">
                      {memories.length} de {MAX_MEMORIES}
                    </span>
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    Preferências que você pediu para o assistente lembrar (por exemplo, “lembre que eu prefiro treinar de manhã”). Só entram depois da sua confirmação, valem apenas para a sua conta e podem ser apagadas a qualquer momento.
                  </p>
                  {memories.length === 0 ? (
                    <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-dim">Nenhuma lembrança guardada.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-line rounded-xl border border-line" aria-label="Lembranças do assistente">
                      {memories.map((m) => (
                        <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                          <span className="min-w-0 text-sm text-fg">{m.content}</span>
                          <ConfirmButton action={deleteAssistantMemory.bind(null, m.id)} confirmLabel="Apagar?" ariaLabel={`Apagar a lembrança: ${m.content}`}>
                            <Trash2 className="size-3.5" />
                          </ConfirmButton>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                  {config && mode.mode === "ia" && (
                    <ActionButton action={testAiConnection} variant="outline">
                      <Sparkles className="size-3.5" /> Testar conexão
                    </ActionButton>
                  )}
                  <ConfirmButton action={clearAssistantHistory} variant="outline" confirmLabel="Apagar tudo?">
                    <Trash2 className="size-3.5" /> Apagar histórico de conversas
                  </ConfirmButton>
                  {memories.length > 0 && (
                    <ConfirmButton action={clearAssistantMemories} variant="outline" confirmLabel="Apagar a memória?">
                      <Brain className="size-3.5" /> Apagar todas as lembranças
                    </ConfirmButton>
                  )}
                </div>
              </div>
            );
          })()}
        </Section>

        <Section id="seguranca" title="Segurança">
          <PasswordForm passwordSet={user.passwordSet} needsCode={needsCode} />
          {(googleLoginAvailable() || googleLink) && (
            <div className="mt-8 border-t border-line pt-6">
              <h3 className="text-[15px] font-semibold text-fg">Entrar com Google</h3>
              {googleLink ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3">
                  <p className="text-sm text-muted">
                    Vinculado a <strong className="text-fg">{googleLink.email}</strong> desde {dateOnly.format(googleLink.createdAt)}
                  </p>
                  {(user.passwordSet || mailOn) && (
                    <ConfirmButton action={unlinkGoogleLogin} size="sm" confirmLabel="Desvincular?">
                      Desvincular
                    </ConfirmButton>
                  )}
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted">Use sua conta Google para entrar sem digitar a senha.</p>
                  <a href="/api/auth/google?next=%2Fajustes%23seguranca" className={buttonClasses("secondary", "sm")}>
                    Vincular conta Google
                  </a>
                </div>
              )}
            </div>
          )}
          <div className="mt-8 border-t border-line pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
                <MonitorSmartphone className="size-4 text-accent" /> Aparelhos conectados
              </h3>
              {devices.length > 1 && (
                <ActionButton action={revokeOtherSessions} variant="quiet" size="sm">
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
                      {d.method !== "senha" && <Badge>{d.method === "google" ? "Google" : d.method === "codigo" ? "Código por e-mail" : "Link do e-mail"}</Badge>}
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
            <div className="mt-4 flex flex-wrap gap-3">
              <LogoutForm action={logoutAction}>
                <Button type="submit" variant="secondary">
                  <LogOut className="size-4" /> Sair deste aparelho
                </Button>
              </LogoutForm>
              <LogoutForm action={logoutEverywhere}>
                <Button type="submit" variant="quiet">
                  Sair de todos os aparelhos
                </Button>
              </LogoutForm>
            </div>
          </div>
        </Section>

        {planInfo && (
          <Section id="plano" title="Seu plano" description="Conheça os planos. O Premium ainda não está à venda e todas as funcionalidades atuais continuam disponíveis gratuitamente.">
            <p className="text-sm text-fg">
              Plano atual: <strong>{planInfo.status.plan === "premium" ? "Premium" : "Free"}</strong>
              {planInfo.status.plan === "premium" && planInfo.status.premiumUntil ? ` até ${planInfo.status.premiumUntil.toLocaleDateString("pt-BR", { timeZone: profile.timezone })}` : ""}
              {planInfo.status.plan === "premium" && !planInfo.status.premiumUntil ? " (sem prazo)" : ""}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <article aria-label="Plano Free" className="min-w-0 rounded-2xl border border-line bg-surface-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-fg">Free</h3>
                  <Badge tone="ok">Disponível</Badge>
                </div>
                <p className="mt-2 text-2xl font-bold text-fg">Grátis</p>
                <p className="mt-1 text-xs text-muted">Sem cobrança. Tudo que já está disponível continua liberado.</p>
                <ul className="mt-4 space-y-2 text-sm text-fg">
                  {planInfo.free.map((e) => <li key={e} className="flex items-start gap-2"><span aria-hidden className="font-bold text-ok">✓</span><span>{ENTITLEMENT_LABEL[e]}</span></li>)}
                </ul>
              </article>
              <article aria-label="Plano Premium" className="min-w-0 rounded-2xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-lg font-semibold text-fg"><Sparkles className="size-5 text-gold" aria-hidden /> Premium</h3>
                  <Badge tone="gold">Em breve</Badge>
                </div>
                <p className="mt-2 text-2xl font-bold text-fg">{PREMIUM_PRICE_LABEL}</p>
                <p className="mt-1 text-xs text-muted">Preço previsto. Benefícios planejados, sujeitos a ajustes.</p>
                <ul className="mt-4 space-y-2 text-sm text-fg">
                  <li>Tudo do Free</li>
                  {planInfo.premiumOnly.map((e) => <li key={e} className="flex items-start gap-2"><span aria-hidden className="font-bold text-gold">✓</span><span>{ENTITLEMENT_LABEL[e]}</span></li>)}
                </ul>
                {!planInfo.activations && <p className="mt-4 rounded-xl bg-surface-2 px-3 py-2 text-center text-sm font-semibold text-muted">Disponível em breve</p>}
              </article>
            </div>
            {!planInfo.activations && <p className="mt-3 text-xs leading-relaxed text-muted" role="status">Somente apresentação. Assinaturas, testes gratuitos e cupons estão indisponíveis. Nenhuma cobrança será feita.</p>}
            {planInfo.activations && (family && !family.controls.allowPurchases ? (
              <p className="mt-4 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">
                O teste do Premium e os cupons precisam da autorização do seu responsável, no painel da família.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {planInfo.status.plan === "free" && !planInfo.status.trialUsed && (
                  <ActionButton action={startPremiumTrial} variant="secondary" size="sm">
                    Testar o Premium por {TRIAL_DAYS} dias (sem cobrança)
                  </ActionButton>
                )}
                <CouponRedeemForm />
              </div>
            ))}
          </Section>
        )}

        <Section id="dados" title="Seus dados" description="Seus dados ficam protegidos por senha e isolados da conta de outras pessoas. Você pode levar tudo com você ou apagar a conta quando quiser.">
          <a href="/api/export" className={buttonClasses("secondary")} download>
            <Download className="size-4" /> Baixar meus dados (JSON)
          </a>
          <details className="group mt-6 rounded-2xl border border-danger-line bg-danger-soft">
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-danger marker:content-none">Excluir conta</summary>
            <div className="border-t border-danger-line px-4 pb-4 pt-3">
              <DeleteAccountForm passwordSet={user.passwordSet} needsCode={needsCode} />
            </div>
          </details>
        </Section>

        <Section id="sobre" title="Sobre o PROJECT 2027">
          <ul className="space-y-3 text-sm leading-relaxed text-muted">
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>
                O app organiza a rotina e acompanha sua evolução, mas <strong className="text-fg">não substitui</strong> médicos, nutricionistas, profissionais de educação física ou fisioterapeutas. Em caso de dor, sintomas ou condição de saúde, procure um profissional.
              </span>
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>As sugestões de alimentação priorizam comida de verdade, variada e suficiente, sem dietas restritivas, jejum ou contagem de calorias. Para menores de 18 anos, não há metas de peso.</span>
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>
                Leia os{" "}
                <a href="/termos" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
                  Termos de Uso
                </a>{" "}
                e a{" "}
                <a href="/privacidade" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
                  Política de Privacidade
                </a>
                .
              </span>
            </li>
            <li className="flex gap-3">
              <LifeBuoy className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>
                Dúvidas, problemas ou sugestões? Veja a{" "}
                <Link href="/ajuda" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
                  central de ajuda
                </Link>{" "}
                ou fale com a equipe. Versão {RELEASE} ({appVersion()}).
              </span>
            </li>
          </ul>
        </Section>
      </SettingsSections>
    </div>
  );
}
