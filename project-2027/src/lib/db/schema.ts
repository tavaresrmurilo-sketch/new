import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { WaterContainer } from "@/lib/hydration";
import type { WorkoutRecord } from "@/lib/training/records";
import type { SetSchemeEntry } from "@/lib/training/set-scheme";
// Caminho relativo: o drizzle-kit e o scripts/migrate.ts carregam este arquivo fora do Next.
import { protectedText, protectedTextArray, sealedJson, sealedText, sealedTextArray, type Opened } from "../data-crypto";

/* -------------------------------------------------------------------------- */
/* Tipos compartilhados das colunas JSON                                        */
/* -------------------------------------------------------------------------- */

export type MealSlot =
  | "cafe_da_manha"
  | "lanche_manha"
  | "almoco"
  | "lanche_tarde"
  | "pre_treino"
  | "pos_treino"
  | "jantar"
  | "ceia";

export type MealTimes = Record<MealSlot, { time: string; enabled: boolean }>;

/** Números de saúde que, com a criptografia ativa, ficam juntos num campo lacrado (ver lib/data/health-numbers). */
export type BodyNumbers = { weightKg: number | null; heightCm: number | null };
export type SleepNumbers = { bedtime: string; wakeTime: string; durationMin: number; quality: number };
export type CheckinNumbers = { energy: number; soreness: number; mood: number; stress: number; pain: boolean };

/** Preferências de interface guardadas no perfil (sincronizam entre aparelhos). */
export type UiPrefs = {
  /** Cartões da tela Hoje escondidos pela pessoa e a ordem escolhida. */
  dashboardHidden?: string[];
  dashboardOrder?: string[];
  /** Quando a pessoa escolheu manter os conteúdos herdados de versões antigas. */
  legacyKeptAt?: string;
  /** Quando ocultou os primeiros passos da tela Hoje e quando concluiu o passo a passo "Personalizar". */
  firstStepsHiddenAt?: string;
  personalizedAt?: string;
  /** Quando fechou o aviso de que o app mudou de nome (contas criadas depois da mudança já nascem com ele fechado). */
  renameSeenAt?: string;
};

export type NotificationPrefs = {
  agenda: boolean;
  tasks: boolean;
  /** Lembrete do treino do dia (academia, casa ou ao ar livre). */
  gym: boolean;
  gymMinutesBefore: number;
  meals: boolean;
  hydration: boolean;
  hydrationIntervalMin: number;
  sleep: boolean;
  sleepMinutesBefore: number;
  dailySummary: boolean;
  checkin: boolean;
  /** Alongamento diário no horário escolhido. */
  stretch: boolean;
  stretchTime: string;
  /** Hábitos do dia ainda não marcados, no horário escolhido. */
  habits: boolean;
  habitsTime: string;
  /** Dias sem treino: convite para se movimentar (caminhada leve etc.). */
  movement: boolean;
  movementTime: string;
  /** Horário silencioso (compromissos e tarefas com horário continuam avisando). */
  quietHours?: boolean;
  quietStart?: string;
  quietEnd?: string;
  /** Máximo de lembretes por dia (0 = sem limite); compromissos e tarefas não entram no corte. */
  maxPerDay?: number;
  /** Revisão da semana no domingo, às 18h. */
  weeklyReview?: boolean;
  /** Dica de recuperação na manhã seguinte a um treino muito intenso (esforço 9–10). */
  recovery?: boolean;
  /** Horário do resumo do dia ("HH:MM"); vazio = 5 minutos depois do horário de acordar. */
  summaryTime?: string;
  /** O que entra no resumo do dia (padrão: treino, compromissos e tarefas). */
  summaryItems?: SummaryItem[];
  /** Convite validado: também avisa no celular (sempre fica na central). */
  invites?: boolean;
  /** Comunicados da equipe: também avisam no celular (sempre ficam na central). */
  announcements?: boolean;
  /** Resposta da equipe a uma solicitação de suporte: também avisa no celular. */
  support?: boolean;
};

export type SummaryItem = "treino" | "agenda" | "tarefas" | "refeicoes" | "agua" | "habitos" | "sono";

export type RecipeIngredient = {
  /** Chave canônica usada no cruzamento com a despensa (ex.: "ovo", "banana"). */
  key: string;
  /** Texto exibido (ex.: "2 ovos"). */
  name: string;
  quantity?: string;
  optional?: boolean;
};

export type RecipeSubstitution = { ingredient: string; options: string[] };

export type AssistantActionView = {
  id: string;
  type: string;
  summary: string;
  status: "pendente" | "confirmada" | "cancelada" | "expirada" | "falhou";
  items?: string[];
  result?: string;
};

/* -------------------------------------------------------------------------- */
/* Autenticação                                                                */
/* -------------------------------------------------------------------------- */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
  /** Data de nascimento informada no cadastro (define a faixa etária e as regras para menores). */
  birthDate: date("birth_date", { mode: "string" }),
  /** Aceite dos Termos de Uso e da Política de Privacidade. */
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  /** Consentimento específico para dados de saúde (LGPD, art. 11). */
  healthConsentAt: timestamp("health_consent_at", { withTimezone: true }),
  /** De 13 a 17 anos: declaração de ciência e autorização do responsável legal. */
  guardianConsentAt: timestamp("guardian_consent_at", { withTimezone: true }),
  /** E-mail confirmado pelo link enviado (ou pelo Google, no login com Google). */
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  /**
   * Contas criadas com o e-mail ativo só entram depois de confirmar o endereço (evita que alguém
   * ocupe o e-mail de outra pessoa). Contas antigas continuam entrando e só veem um aviso.
   */
  verificationRequired: boolean("verification_required").notNull().default(false),
  /** false nas contas criadas pelo Google que ainda não definiram uma senha própria. */
  passwordSet: boolean("password_set").notNull().default(true),
  /** Menores de 18: e-mail do responsável que confirma a autorização pelo link enviado. */
  guardianEmail: protectedText("users", "guardian_email"),
  guardianConfirmedAt: timestamp("guardian_confirmed_at", { withTimezone: true }),
  /** "user" ou "admin". Só um administrador (ou a ativação inicial com token do servidor) muda isso. */
  role: text("role").notNull().default("user"),
  /** Plano da conta: "free" ou "premium" (sem cobrança ativa por enquanto). */
  plan: text("plan").notNull().default("free"),
  /** Premium com prazo (teste gratuito, cupom ou benefício da equipe); vazio = sem prazo. */
  premiumUntil: timestamp("premium_until", { withTimezone: true }),
  /** De onde veio o plano atual: equipe | teste | cupom (vazio = Free padrão). */
  planSource: text("plan_source"),
  /** Conta de teste (e-mail de domínio reservado a testes): fica fora das métricas e do painel de uso. */
  isTest: boolean("is_test").notNull().default(false),
  /** Origem do cadastro (categoria: google, instagram, whatsapp, indicacao, direto...), sem identificar a pessoa. */
  signupSource: text("signup_source"),
  /** Código de convite próprio (link /convite/CODIGO), criado na primeira vez que a pessoa abre "Convidar amigos". */
  referralCode: text("referral_code").unique(),
  /** Conta suspensa por um administrador: não entra e as sessões são encerradas. */
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspendedReason: text("suspended_reason"),
  /** "pessoa" (usa o app) ou "responsavel" (conta só para acompanhar adolescentes, sem perfil de saúde). */
  kind: text("kind").notNull().default("pessoa"),
  /** Exclusão pedida pelo responsável: a conta e os dados são apagados nesta data (dá para cancelar antes). */
  deletionScheduledFor: timestamp("deletion_scheduled_for", { withTimezone: true }),
  deletionRequestedBy: uuid("deletion_requested_by"),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    userAgent: text("user_agent"),
    /** Como entrou: "senha", "google", "codigo" ou "link" (link de e-mail). */
    method: text("method").notNull().default("senha"),
    /** Quando esta sessão passou pela verificação em duas etapas (exigida no painel administrativo). */
    mfaVerifiedAt: timestamp("mfa_verified_at", { withTimezone: true }),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/**
 * Verificação em duas etapas por aplicativo autenticador (TOTP, RFC 6238), exigida dos
 * administradores. O segredo fica cifrado (AES-256-GCM); null em confirmedAt = configuração em curso.
 */
export const mfaFactors = pgTable("mfa_factors", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  secretEnc: text("secret_enc").notNull(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  /** Último intervalo de 30 s aceito: o mesmo código não vale duas vezes. */
  lastStep: bigint("last_step", { mode: "number" }),
  /** Chave invalidada (ex.: exposta): deixa de liberar o painel até ser renovada. */
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedReason: text("revoked_reason"),
  /** Chave nova aguardando confirmação (cifrada). Vence em minutos; a atual só sai quando a nova é confirmada. */
  pendingSecretEnc: text("pending_secret_enc"),
  pendingCreatedAt: timestamp("pending_created_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Códigos de recuperação da verificação em duas etapas (uso único; só o HMAC fica no banco). */
export const mfaRecoveryCodes = pgTable(
  "mfa_recovery_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    /** Só no código de ativação entregue a um administrador novo; os de recuperação não vencem. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("mfa_recovery_user_idx").on(t.userId)],
);

/**
 * Passkeys (WebAuthn/FIDO2) dos administradores: um registro por aparelho autorizado. Guarda só a
 * chave PÚBLICA e dados do aparelho; a chave privada e a biometria nunca saem do aparelho da pessoa.
 */
export const adminPasskeys = pgTable(
  "admin_passkeys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Identificador da credencial (base64url), único entre todas as contas. */
    credentialId: text("credential_id").notNull().unique(),
    /** Chave pública COSE (base64url). */
    publicKey: text("public_key").notNull(),
    /** Contador de assinaturas do aparelho (0 nas passkeys sincronizadas): detecta clonagem. */
    counter: bigint("counter", { mode: "number" }).notNull().default(0),
    transports: text("transports").array().notNull().default(sql`'{}'::text[]`),
    /** Site em que foi criada (RP ID): só vale nele. */
    rpId: text("rp_id").notNull(),
    /** Modelo do gerenciador de passkeys (ex.: Senhas da Apple, Samsung Pass, Windows Hello). */
    aaguid: text("aaguid"),
    /** Já copiada para a conta da pessoa (iCloud, Google...) ou presa a um aparelho, segundo ele mesmo informa. */
    synced: boolean("synced").notNull().default(false),
    label: text("label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("admin_passkeys_user_idx").on(t.userId)],
);

/**
 * Desafio WebAuthn em aberto: um por sessão e finalidade (pedir outro substitui o anterior). Só o
 * HMAC fica no banco; é apagado no primeiro uso, então nunca vale duas vezes.
 */
export const webauthnChallenges = pgTable(
  "webauthn_challenges",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    /** "cadastro" ou "verificacao". */
    purpose: text("purpose").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    challengeHash: text("challenge_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.purpose] }), index("webauthn_challenges_expires_idx").on(t.expiresAt)],
);

/** Links enviados por e-mail (confirmação, nova senha, autorização do responsável). Só o hash fica no banco. */
export const emailTokens = pgTable(
  "email_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    email: protectedText("email_tokens", "email").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("email_tokens_user_idx").on(t.userId, t.purpose)],
);

/** Contas externas vinculadas (login com Google). */
export const oauthAccounts = pgTable(
  "oauth_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    email: protectedText("oauth_accounts", "email"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("oauth_provider_subject_idx").on(t.provider, t.subject), index("oauth_user_idx").on(t.userId)],
);

/**
 * Registro dos e-mails enviados (para limites diários e o painel). O destinatário é guardado só
 * como HMAC. Para domínios reservados a testes (example.com, .test), o conteúdo fica aqui em vez
 * de ser enviado (caixa de saída de testes, lida só com segredo — ver /api/test/outbox).
 */
export const emailLog = pgTable(
  "email_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    kind: text("kind").notNull(),
    toHash: text("to_hash").notNull(),
    provider: text("provider").notNull(),
    status: text("status").notNull(),
    error: text("error"),
    /** Código da falha (ver src/lib/email/errors.ts), para agrupar e orientar no painel. */
    errorCode: text("error_code"),
    /** Tentativas feitas (1 ou 2: uma nova tentativa em instabilidade passageira do provedor). */
    attempts: integer("attempts").notNull().default(1),
    /** Identificador devolvido pelo provedor (prova de que ele aceitou o e-mail). */
    providerMessageId: text("provider_message_id"),
    /** Situação da entrega consultada depois na Brevo: entregue, adiado, falhou ou spam. */
    delivery: text("delivery"),
    deliveryDetail: text("delivery_detail"),
    deliveryCheckedAt: timestamp("delivery_checked_at", { withTimezone: true }),
    /** Só para destinatários de teste (example.com, .test): assunto e corpo, apagados em 1 dia. */
    testTo: text("test_to"),
    testBody: text("test_body"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("email_log_created_idx").on(t.createdAt), index("email_log_test_to_idx").on(t.testTo)],
);

/**
 * Código de acesso enviado por e-mail (entrar ou criar conta sem senha): 6 dígitos, válido por
 * 10 minutos, uso único e no máximo 5 tentativas. Guarda só HMACs (do e-mail e do código).
 */
export const loginCodes = pgTable(
  "login_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    emailHash: text("email_hash").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("login_codes_email_idx").on(t.emailHash, t.createdAt)],
);

export const authAttempts = pgTable(
  "auth_attempts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    key: text("key").notNull(),
    success: boolean("success").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("auth_attempts_key_idx").on(t.key, t.createdAt)],
);

/**
 * Alterações feitas por cada conta no dia atual, só para o teto contra abusos (action-quota.ts): uma
 * linha por conta, com a soma. Não guarda o que foi feito nem os dias anteriores.
 */
export const actionQuota = pgTable("action_quota", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  count: integer("count").notNull().default(0),
});

/* -------------------------------------------------------------------------- */
/* Perfil e preferências                                                       */
/* -------------------------------------------------------------------------- */

export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  diveEvents: text("dive_events").array().notNull().default(sql`'{}'::text[]`),
  club: text("club"),
  coachName: text("coach_name"),
  prepStartDate: date("prep_start_date", { mode: "string" }).notNull().default("2026-12-05"),
  returnDate: date("return_date", { mode: "string" }),
  returnTime: text("return_time").notNull().default("08:00"),
  returnLabel: text("return_label").notNull().default("Meu marco"),
  gymDays: integer("gym_days").array().notNull().default(sql`'{1,3,5}'::integer[]`),
  gymTime: text("gym_time").notNull().default("16:00"),
  gymDurationMin: integer("gym_duration_min").notNull().default(75),
  wakeTime: text("wake_time").notNull().default("07:00"),
  sleepTime: text("sleep_time").notNull().default("22:30"),
  mealTimes: jsonb("meal_times").$type<MealTimes>().notNull(),
  hydrationGoalMl: integer("hydration_goal_ml").notNull().default(2000),
  waterContainers: jsonb("water_containers")
    .$type<WaterContainer[]>()
    .notNull()
    .default(sql`'[{"label":"Copo","ml":200},{"label":"Caneca","ml":300},{"label":"Garrafa","ml":500}]'::jsonb`),
  dietaryPattern: text("dietary_pattern").notNull().default("onivoro"),
  allergies: protectedTextArray("profiles", "allergies").notNull().default(sql`'{}'::text[]`),
  dislikes: text("dislikes").array().notNull().default(sql`'{}'::text[]`),
  likes: text("likes").array().notNull().default(sql`'{}'::text[]`),
  notificationPrefs: jsonb("notification_prefs").$type<NotificationPrefs>().notNull(),
  /** Objetivos escolhidos no onboarding (ver lib/profile-options). */
  goals: text("goals").array().notNull().default(sql`'{}'::text[]`),
  experienceLevel: text("experience_level").notNull().default("iniciante"),
  trainingPlace: text("training_place").notNull().default("academia"),
  activities: text("activities").array().notNull().default(sql`'{}'::text[]`),
  /** Equipamentos disponíveis (ver lib/training/equipment). Vazio = padrão do local de treino. */
  equipment: text("equipment").array().notNull().default(sql`'{}'::text[]`),
  /** Limitações ou cuidados informados pela pessoa (texto livre, opcional). */
  limitations: sealedText("profiles", "limitations"),
  /** Peso (kg) e altura (cm), opcionais. Para menores, nunca usados em metas ou comparações. */
  weightKg: real("weight_kg"),
  heightCm: smallint("height_cm"),
  /** Peso e altura lacrados, com a criptografia ativa (as duas colunas acima ficam vazias). Ver lib/data/health-numbers. */
  body: sealedJson<BodyNumbers>("profiles", "body_sealed"),
  /** Preferências de interface: cartões da tela Hoje e avisos dispensados. */
  uiPrefs: jsonb("ui_prefs").$type<UiPrefs>().notNull().default(sql`'{}'::jsonb`),
  aiEnabled: boolean("ai_enabled").notNull().default(true),
  /** Consentimento para enviar dados ao provedor de IA (só maiores de 18). */
  aiConsentAt: timestamp("ai_consent_at", { withTimezone: true }),
  /** Provedor ao qual a pessoa consentiu (trocar de provedor pede um novo consentimento). */
  aiConsentProvider: text("ai_consent_provider"),
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/* -------------------------------------------------------------------------- */
/* Organização pessoal                                                         */
/* -------------------------------------------------------------------------- */

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: protectedText("tasks", "title").notNull(),
    notes: protectedText("tasks", "notes"),
    dueDate: date("due_date", { mode: "string" }),
    dueTime: text("due_time"),
    priority: smallint("priority").notNull().default(2),
    category: text("category").notNull().default("pessoal"),
    repeat: text("repeat").notNull().default("none"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: text("created_by").notNull().default("usuario"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("tasks_user_idx").on(t.userId, t.completedAt, t.dueDate)],
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: protectedText("events", "title").notNull(),
    category: text("category").notNull().default("pessoal"),
    date: date("date", { mode: "string" }).notNull(),
    startTime: text("start_time"),
    endTime: text("end_time"),
    allDay: boolean("all_day").notNull().default(false),
    location: protectedText("events", "location"),
    notes: protectedText("events", "notes"),
    recurrence: text("recurrence").notNull().default("none"),
    recurrenceDays: integer("recurrence_days").array().notNull().default(sql`'{}'::integer[]`),
    recurrenceUntil: date("recurrence_until", { mode: "string" }),
    exceptions: date("exceptions", { mode: "string" }).array().notNull().default(sql`'{}'::date[]`),
    reminderMinutes: integer("reminder_minutes"),
    syncGoogle: boolean("sync_google").notNull().default(false),
    googleEventId: text("google_event_id"),
    createdBy: text("created_by").notNull().default("usuario"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("events_user_date_idx").on(t.userId, t.date)],
);

export const habits = pgTable(
  "habits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: protectedText("habits", "name").notNull(),
    icon: text("icon").notNull().default("check"),
    color: text("color").notNull().default("blue"),
    targetDays: integer("target_days").array().notNull().default(sql`'{0,1,2,3,4,5,6}'::integer[]`),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("habits_user_idx").on(t.userId)],
);

export const habitLogs = pgTable(
  "habit_logs",
  {
    habitId: uuid("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.habitId, t.date] }), index("habit_logs_user_date_idx").on(t.userId, t.date)],
);

/* -------------------------------------------------------------------------- */
/* Academia                                                                    */
/* -------------------------------------------------------------------------- */

export const exercises = pgTable(
  "exercises",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** null = exercício da biblioteca do app (somente leitura). */
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug"),
    name: text("name").notNull(),
    muscleGroup: text("muscle_group").notNull(),
    category: text("category").notNull(),
    equipment: text("equipment").notNull().default("Peso corporal"),
    instructions: text("instructions").notNull().default(""),
    safetyTips: text("safety_tips").notNull().default(""),
    /** Benefício do exercício (coluna mantida com o nome original). */
    benefit: text("diving_benefit").notNull().default(""),
    measure: text("measure").notNull().default("reps"),
    /**
     * Exercício da pessoa com o nome exato da ficha da academia, ligado ao da biblioteca quando é o
     * mesmo movimento: mostra a demonstração e o "como fazer" sem trocar o nome prescrito.
     */
    basedOnId: uuid("based_on_id").references((): AnyPgColumn => exercises.id, { onDelete: "set null" }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("exercises_slug_idx").on(t.slug), index("exercises_user_idx").on(t.userId)],
);

export const workoutPlans = pgTable(
  "workout_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    focus: text("focus").notNull().default(""),
    notes: protectedText("workout_plans", "notes").notNull().default(""),
    weekdays: integer("weekdays").array().notNull().default(sql`'{}'::integer[]`),
    /** Horário do treino desta ficha ("HH:MM"), usado no lembrete; vazio = horário do perfil. */
    reminderTime: text("reminder_time"),
    color: text("color").notNull().default("blue"),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    /** "atleta" = a própria pessoa (valor histórico mantido), "instrutor" = profissional pelo link. */
    updatedBy: text("updated_by").notNull().default("atleta"),
    updatedByName: text("updated_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("workout_plans_user_idx").on(t.userId)],
);

export const workoutPlanExercises = pgTable(
  "workout_plan_exercises",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => workoutPlans.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "restrict" }),
    position: integer("position").notNull().default(0),
    sets: integer("sets").notNull().default(3),
    reps: text("reps").notNull().default("10"),
    targetLoadKg: real("target_load_kg"),
    /**
     * Séries prescritas uma a uma (repetições e carga de cada série), como na ficha da academia.
     * Vazio nas fichas antigas: valem "sets", "reps" e "target_load_kg" (lib/training/set-scheme).
     */
    setScheme: jsonb("set_scheme").$type<SetSchemeEntry[]>(),
    restSeconds: integer("rest_seconds").notNull().default(90),
    notes: protectedText("workout_plan_exercises", "notes").notNull().default(""),
  },
  (t) => [index("wpe_plan_idx").on(t.planId)],
);

export const workoutSessions = pgTable(
  "workout_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planId: uuid("plan_id").references(() => workoutPlans.id, { onDelete: "set null" }),
    planName: text("plan_name").notNull().default("Treino livre"),
    date: date("date", { mode: "string" }).notNull(),
    status: text("status").notNull().default("em_andamento"),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    perceivedEffort: smallint("perceived_effort"),
    notes: protectedText("workout_sessions", "notes"),
    /** Duração calculada ao concluir: do início até a última série feita (ou até concluir). */
    durationSec: integer("duration_sec"),
    /** Recordes pessoais batidos neste treino (lib/training/records). */
    records: jsonb("records").$type<WorkoutRecord[]>().notNull().default(sql`'[]'::jsonb`),
    /** Início da pausa atual (null = não está pausado). */
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    /** Segundos de pausas já encerradas (descontados do cronômetro). */
    pausedSec: integer("paused_sec").notNull().default(0),
    /** Última série salva, marcada ou alterada: detecta treinos esquecidos em andamento. */
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
  },
  (t) => [index("workout_sessions_user_date_idx").on(t.userId, t.date)],
);

export const workoutSets = pgTable(
  "workout_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => workoutSessions.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "restrict" }),
    position: integer("position").notNull().default(0),
    setNumber: integer("set_number").notNull(),
    targetReps: text("target_reps"),
    reps: integer("reps"),
    loadKg: real("load_kg"),
    /** Carga planejada na ficha para esta série (a realizada fica em load_kg). */
    targetLoadKg: real("target_load_kg"),
    durationSec: integer("duration_sec"),
    restSeconds: integer("rest_seconds").notNull().default(90),
    completed: boolean("completed").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("workout_sets_session_idx").on(t.sessionId), index("workout_sets_exercise_idx").on(t.exerciseId)],
);

/* -------------------------------------------------------------------------- */
/* Alimentação                                                                 */
/* -------------------------------------------------------------------------- */

export const recipes = pgTable(
  "recipes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** null = receita da biblioteca do app. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    slots: text("slots").array().notNull().default(sql`'{}'::text[]`),
    prepMinutes: integer("prep_minutes").notNull().default(15),
    difficulty: text("difficulty").notNull().default("facil"),
    servings: integer("servings").notNull().default(1),
    ingredients: jsonb("ingredients").$type<RecipeIngredient[]>().notNull(),
    steps: jsonb("steps").$type<string[]>().notNull(),
    substitutions: jsonb("substitutions").$type<RecipeSubstitution[]>().notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    allergens: text("allergens").array().notNull().default(sql`'{}'::text[]`),
    tips: text("tips").notNull().default(""),
    source: text("source").notNull().default("app"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("recipes_slug_idx").on(t.slug), index("recipes_user_idx").on(t.userId)],
);

export const recipeFavorites = pgTable(
  "recipe_favorites",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.recipeId] })],
);

export const pantryItems = pgTable(
  "pantry_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalized: text("normalized").notNull(),
    category: text("category").notNull().default("outros"),
    location: text("location").notNull().default("geladeira"),
    quantity: text("quantity"),
    expiresOn: date("expires_on", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("pantry_user_name_idx").on(t.userId, t.normalized)],
);

export const shoppingItems = pgTable(
  "shopping_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalized: text("normalized").notNull(),
    quantity: text("quantity"),
    category: text("category").notNull().default("outros"),
    checked: boolean("checked").notNull().default(false),
    sourceRecipeId: uuid("source_recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    sourceLabel: text("source_label"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("shopping_user_name_idx").on(t.userId, t.normalized)],
);

export const meals = pgTable(
  "meals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    slot: text("slot").notNull(),
    title: text("title").notNull(),
    recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    notes: protectedText("meals", "notes"),
    status: text("status").notNull().default("planejada"),
    createdBy: text("created_by").notNull().default("usuario"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("meals_user_date_idx").on(t.userId, t.date)],
);

/* -------------------------------------------------------------------------- */
/* Evolução (metas, recordes e diário; competições ficam guardadas no banco)   */
/* -------------------------------------------------------------------------- */

export const personalRecords = pgTable(
  "personal_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull().default("forca"),
    name: text("name").notNull(),
    value: real("value").notNull(),
    unit: text("unit").notNull().default("kg"),
    betterDirection: text("better_direction").notNull().default("maior"),
    date: date("date", { mode: "string" }).notNull(),
    notes: protectedText("personal_records", "notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("prs_user_idx").on(t.userId, t.name)],
);

export const competitions = pgTable(
  "competitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    location: text("location"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }),
    level: text("level").notNull().default("estadual"),
    status: text("status").notNull().default("planejada"),
    notes: protectedText("competitions", "notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("competitions_user_idx").on(t.userId, t.startDate)],
);

export const competitionResults = pgTable(
  "competition_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    competitionId: uuid("competition_id")
      .notNull()
      .references(() => competitions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    ageGroup: text("age_group"),
    placement: integer("placement"),
    totalScore: real("total_score"),
    medal: text("medal"),
    notes: protectedText("competition_results", "notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("results_competition_idx").on(t.competitionId), index("results_user_idx").on(t.userId)],
);

export const diveScores = pgTable(
  "dive_scores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    context: text("context").notNull().default("treino"),
    competitionId: uuid("competition_id").references(() => competitions.id, { onDelete: "set null" }),
    event: text("event").notNull(),
    diveCode: text("dive_code").notNull(),
    difficulty: real("difficulty").notNull(),
    judgeScores: real("judge_scores").array().notNull().default(sql`'{}'::real[]`),
    totalScore: real("total_score").notNull(),
    notes: protectedText("dive_scores", "notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("dive_scores_user_idx").on(t.userId, t.date)],
);

export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: protectedText("goals", "title").notNull(),
    description: protectedText("goals", "description"),
    category: text("category").notNull().default("saude"),
    targetValue: real("target_value"),
    currentValue: real("current_value"),
    unit: text("unit"),
    targetDate: date("target_date", { mode: "string" }),
    status: text("status").notNull().default("ativa"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("goals_user_idx").on(t.userId)],
);

export const qualifyingStandards = pgTable(
  "qualifying_standards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    competition: text("competition").notNull(),
    event: text("event").notNull(),
    ageGroup: text("age_group"),
    requiredScore: real("required_score").notNull(),
    validFrom: date("valid_from", { mode: "string" }),
    deadline: date("deadline", { mode: "string" }),
    source: text("source"),
    notes: protectedText("qualifying_standards", "notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("standards_user_idx").on(t.userId)],
);

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    title: sealedText("journal_entries", "title"),
    content: sealedText("journal_entries", "content").notNull(),
    mood: smallint("mood"),
    energy: smallint("energy"),
    tags: sealedTextArray("journal_entries", "tags").notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("journal_user_date_idx").on(t.userId, t.date)],
);

/* -------------------------------------------------------------------------- */
/* Sono e recuperação                                                          */
/* -------------------------------------------------------------------------- */

export const sleepLogs = pgTable(
  "sleep_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Data da manhã em que acordou. */
    date: date("date", { mode: "string" }).notNull(),
    bedtime: text("bedtime").notNull(),
    wakeTime: text("wake_time").notNull(),
    durationMin: integer("duration_min").notNull(),
    quality: smallint("quality").notNull().default(3),
    /** Horários, duração e qualidade lacrados, com a criptografia ativa (as colunas acima ficam zeradas). */
    details: sealedJson<SleepNumbers>("sleep_logs", "details_sealed"),
    notes: sealedText("sleep_logs", "notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("sleep_user_date_idx").on(t.userId, t.date)],
);

/** Diário alimentar: cada alimento registrado, com os valores calculados na hora do registro. */
export const foodEntries = pgTable(
  "food_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    slot: text("slot").notNull(),
    /** "taco" (tabela), "rotulo" (código de barras), "foto" (estimativa por IA) ou "manual". */
    source: text("source").notNull(),
    /** Id da TACO ou código de barras. */
    foodRef: text("food_ref"),
    name: text("name").notNull(),
    brand: text("brand"),
    quantityG: real("quantity_g"),
    portionLabel: text("portion_label"),
    kcal: real("kcal"),
    proteinG: real("protein_g"),
    carbsG: real("carbs_g"),
    fatG: real("fat_g"),
    fiberG: real("fiber_g"),
    sodiumMg: real("sodium_mg"),
    /** Porção ou valores estimados (foto, registro manual) — nunca apresentados como medição. */
    estimated: boolean("estimated").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("food_entries_user_date_idx").on(t.userId, t.date)],
);

/** Cache das consultas ao Open Food Facts (dados públicos do rótulo, sem dados de pessoas). */
export const foodProducts = pgTable("food_products", {
  barcode: text("barcode").primaryKey(),
  found: boolean("found").notNull(),
  name: text("name"),
  brand: text("brand"),
  quantity: text("quantity"),
  servingG: real("serving_g"),
  per100: jsonb("per100").$type<Record<string, number | null>>(),
  imageUrl: text("image_url"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).defaultNow().notNull(),
});

export const hydrationLogs = pgTable(
  "hydration_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    amountMl: integer("amount_ml").notNull(),
    /** Id gerado no aparelho: o mesmo registro reenviado depois de ficar offline não duplica. */
    clientId: text("client_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("hydration_user_date_idx").on(t.userId, t.date), uniqueIndex("hydration_user_client_idx").on(t.userId, t.clientId)],
);

export const wellnessCheckins = pgTable(
  "wellness_checkins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    energy: smallint("energy").notNull(),
    soreness: smallint("soreness").notNull(),
    mood: smallint("mood").notNull(),
    stress: smallint("stress").notNull(),
    pain: boolean("pain").notNull().default(false),
    /** Respostas lacradas, com a criptografia ativa (as colunas acima ficam zeradas). */
    answers: sealedJson<CheckinNumbers>("wellness_checkins", "answers_sealed"),
    painNotes: sealedText("wellness_checkins", "pain_notes"),
    notes: sealedText("wellness_checkins", "notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("checkin_user_date_idx").on(t.userId, t.date)],
);

export const restDays = pgTable(
  "rest_days",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    type: text("type").notNull().default("total"),
    notes: sealedText("rest_days", "notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("rest_user_date_idx").on(t.userId, t.date)],
);

export const mobilityLogs = pgTable(
  "mobility_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    routineSlug: text("routine_slug").notNull(),
    durationMin: integer("duration_min").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("mobility_user_date_idx").on(t.userId, t.date)],
);

/* -------------------------------------------------------------------------- */
/* Notificações                                                                */
/* -------------------------------------------------------------------------- */

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    /**
     * Sessão deste aparelho: sair da conta nele desliga as notificações. Sem chave estrangeira, porque
     * o fim natural da sessão (30 dias sem uso) não desliga nada e as sessões não vão para as cópias.
     */
    sessionId: uuid("session_id"),
    failureCount: integer("failure_count").notNull().default(0),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("push_user_idx").on(t.userId)],
);

export const notificationLog = pgTable(
  "notification_log",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
    /** enviado | pulado (a pessoa pulou só hoje) | adiado (vai sair mais tarde, ver snoozed_reminders). */
    status: text("status").notNull().default("enviado"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/**
 * Central de notificações: histórico do que o app avisou (lembretes, comunicados, convites),
 * guardado por 90 dias, com lidas e não lidas. Cada aviso abre a tela certa ao ser tocado.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** treino | alimentacao | hidratacao | sono | habitos | agenda | resumos | convites | comunicados | sistema */
    category: text("category").notNull(),
    title: protectedText("notifications", "title").notNull(),
    body: protectedText("notifications", "body").notNull(),
    /** Tela do app aberta ao tocar (sempre um caminho interno). */
    url: text("url").notNull(),
    /** Etiqueta do aviso: um aviso novo com a mesma etiqueta substitui o anterior ainda não lido. */
    tag: text("tag"),
    /** Controle de duplicidade: a mesma chave nunca gera duas notificações para a mesma conta. */
    dedupeKey: text("dedupe_key").notNull(),
    /** Quando chegou em pelo menos um aparelho (vazio = só na central). */
    pushedAt: timestamp("pushed_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notifications_user_dedupe_idx").on(t.userId, t.dedupeKey),
    index("notifications_user_created_idx").on(t.userId, t.createdAt),
    index("notifications_unread_idx").on(t.userId).where(sql`${t.readAt} is null`),
  ],
);

/** Lembretes adiados pela pessoa ("Adiar 30 min" na notificação), entregues pelo agendador. */
export const snoozedReminders = pgTable(
  "snoozed_reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: protectedText("snoozed_reminders", "title").notNull(),
    body: protectedText("snoozed_reminders", "body").notNull(),
    url: text("url").notNull(),
    tag: text("tag"),
    /** Lembrete do dia que foi adiado pela tela "Lembretes de hoje" (para desfazer). */
    reminderKey: text("reminder_key"),
    sendAt: timestamp("send_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("snoozed_reminders_send_at_idx").on(t.sendAt), index("snoozed_reminders_user_idx").on(t.userId)],
);

/* -------------------------------------------------------------------------- */
/* Assistente com IA                                                           */
/* -------------------------------------------------------------------------- */

/** O que a pessoa pediu para o assistente lembrar (só com a confirmação dela; apagável em Ajustes). */
export const aiMemories = pgTable(
  "ai_memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    content: sealedText("ai_memories", "content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("ai_memories_user_idx").on(t.userId)],
);

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: sealedText("ai_conversations", "title").notNull().default(sql`'Nova conversa'`),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("ai_conv_user_idx").on(t.userId, t.updatedAt)],
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: sealedText("ai_messages", "content").notNull(),
    actions: sealedJson<AssistantActionView[]>("ai_messages", "actions").notNull().default(sql`'[]'::jsonb`),
    engine: text("engine"),
    /** A resposta usou eventos do Google Agenda? Nulo nas mensagens de antes da versão 1.3. */
    usedGoogle: boolean("used_google"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("ai_msg_conv_idx").on(t.conversationId, t.createdAt)],
);

export const aiPendingActions = pgTable(
  "ai_pending_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(() => aiConversations.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    payload: sealedJson<Record<string, unknown>>("ai_pending_actions", "payload").notNull(),
    summary: sealedText("ai_pending_actions", "summary").notNull(),
    status: text("status").notNull().default("pendente"),
    result: sealedText("ai_pending_actions", "result"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("ai_actions_user_idx").on(t.userId, t.status)],
);

/* -------------------------------------------------------------------------- */
/* Integrações e compartilhamento                                              */
/* -------------------------------------------------------------------------- */

export const googleAccounts = pgTable("google_accounts", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  email: protectedText("google_accounts", "email"),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  accessTokenEnc: text("access_token_enc"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  calendarId: text("calendar_id").notNull().default("primary"),
  showEvents: boolean("show_events").notNull().default(true),
  connectedAt: timestamp("connected_at", { withTimezone: true }).defaultNow().notNull(),
  lastError: text("last_error"),
  /** Quando a pessoa autorizou enviar os eventos à IA externa, e a qual provedor (lib/ai/google-share.ts). */
  aiAllowedAt: timestamp("ai_allowed_at", { withTimezone: true }),
  aiAllowedProvider: text("ai_allowed_provider"),
});

export const shareLinks = pgTable(
  "share_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    label: text("label").notNull(),
    scope: text("scope").notNull().default("fichas"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("share_links_user_idx").on(t.userId)],
);

/* -------------------------------------------------------------------------- */
/* Relações (API relacional do Drizzle)                                        */
/* -------------------------------------------------------------------------- */

export const workoutPlansRelations = relations(workoutPlans, ({ many }) => ({
  items: many(workoutPlanExercises),
}));

export const workoutPlanExercisesRelations = relations(workoutPlanExercises, ({ one }) => ({
  plan: one(workoutPlans, { fields: [workoutPlanExercises.planId], references: [workoutPlans.id] }),
  exercise: one(exercises, { fields: [workoutPlanExercises.exerciseId], references: [exercises.id] }),
}));

export const workoutSessionsRelations = relations(workoutSessions, ({ many }) => ({
  sets: many(workoutSets),
}));

export const workoutSetsRelations = relations(workoutSets, ({ one }) => ({
  session: one(workoutSessions, { fields: [workoutSets.sessionId], references: [workoutSessions.id] }),
  exercise: one(exercises, { fields: [workoutSets.exerciseId], references: [exercises.id] }),
}));

export const competitionsRelations = relations(competitions, ({ many }) => ({
  results: many(competitionResults),
}));

export const competitionResultsRelations = relations(competitionResults, ({ one }) => ({
  competition: one(competitions, {
    fields: [competitionResults.competitionId],
    references: [competitions.id],
  }),
}));

export type Profile = typeof profiles.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type CalendarEvent = typeof events.$inferSelect;
export type Habit = typeof habits.$inferSelect;
export type Exercise = typeof exercises.$inferSelect;
export type WorkoutPlan = typeof workoutPlans.$inferSelect;
export type WorkoutPlanExercise = typeof workoutPlanExercises.$inferSelect;
export type WorkoutSession = typeof workoutSessions.$inferSelect;
export type WorkoutSet = typeof workoutSets.$inferSelect;
export type Recipe = typeof recipes.$inferSelect;
export type PantryItem = typeof pantryItems.$inferSelect;
export type ShoppingItem = typeof shoppingItems.$inferSelect;
export type Meal = typeof meals.$inferSelect;
export type FoodEntry = typeof foodEntries.$inferSelect;
export type PersonalRecord = typeof personalRecords.$inferSelect;
export type Competition = typeof competitions.$inferSelect;
export type CompetitionResult = typeof competitionResults.$inferSelect;
export type DiveScore = typeof diveScores.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type QualifyingStandard = typeof qualifyingStandards.$inferSelect;
/** Já abertos para a pessoa dona (as consultas em lib/data abrem as linhas). */
export type JournalEntry = Opened<typeof journalEntries.$inferSelect>;
export type SleepLog = Opened<typeof sleepLogs.$inferSelect>;
export type WellnessCheckin = Opened<typeof wellnessCheckins.$inferSelect>;
export type RestDay = Opened<typeof restDays.$inferSelect>;

/* -------------------------------------------------------------------------- */
/* Administração, métricas e operação                                          */
/* -------------------------------------------------------------------------- */

/** Um registro por pessoa por dia em que ela usou o app (DAU, MAU e retenção). */
export const dailyActivity = pgTable(
  "daily_activity",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] }), index("daily_activity_date_idx").on(t.date)],
);

/* -------------------------------------------------------------------------- */
/* Pontos e ranking (regras em lib/points/engine; cálculo em lib/data/points)   */
/* -------------------------------------------------------------------------- */

/**
 * Pontuação de cada pessoa. `carried` guarda o que ela já tinha antes de os pontos existirem: ninguém
 * perde nível com a mudança. Os dias a partir de `since` ficam em point_days.
 */
export const pointAccounts = pgTable("point_accounts", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  since: date("since", { mode: "string" }).notNull(),
  carried: integer("carried").notNull().default(0),
  /** Último dia calculado: o próximo cálculo parte daqui. */
  computedThrough: date("computed_through", { mode: "string" }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Pontos de cada dia, calculados no servidor a partir dos registros. Só o total: de onde ele veio
 * (água, sono, refeições...) não é guardado.
 */
export const pointDays = pgTable(
  "point_days",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    points: smallint("points").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] })],
);

/**
 * Quem escolheu participar do ranking, com o apelido sorteado pelo app. Sair apaga a linha. Menores de
 * 18 anos não entram (a conferência é feita ao entrar e de novo em cada leitura).
 */
export const rankingMembers = pgTable("ranking_members", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  nickname: text("nickname").notNull().unique(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Indicações: quem convidou quem (pelo link ou código). Quem convidou vê só contagens, nunca o nome
 * nem os dados de quem entrou. O convite vale depois que a pessoa usa o app de verdade (lib/referrals).
 */
export const referrals = pgTable(
  "referrals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    referrerId: uuid("referrer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    referredId: uuid("referred_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    /** "pendente" (aguardando uso), "valida" ou "invalida". */
    status: text("status").notNull().default("pendente"),
    /** Motivo quando não vale (ex.: limite_rede, limite_diario, propria_conta, sem_uso). */
    reason: text("reason"),
    /** HMAC do IP do cadastro (nunca o IP): limita muitos cadastros da mesma rede no mesmo convite. */
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [index("referrals_referrer_idx").on(t.referrerId, t.status), index("referrals_created_idx").on(t.createdAt)],
);

/**
 * Página inicial pública: visitas e cliques em "Criar conta" por dia e origem (categoria, como
 * google ou whatsapp). Só contagens: nada identifica quem visitou (nem IP, nem cookie de rastreio).
 */
export const landingDaily = pgTable(
  "landing_daily",
  {
    day: date("day", { mode: "string" }).notNull(),
    source: text("source").notNull(),
    views: integer("views").notNull().default(0),
    ctaClicks: integer("cta_clicks").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.source] })],
);

/** Uso das funcionalidades por dia (contagem por pessoa; o painel mostra só agregados). */
export const featureUsage = pgTable(
  "feature_usage",
  {
    date: date("date", { mode: "string" }).notNull(),
    feature: text("feature").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    count: integer("count").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.date, t.feature, t.userId] }), index("feature_usage_date_idx").on(t.date, t.feature)],
);

/** Comunicados da equipe exibidos no app (e, opcionalmente, enviados como notificação). */
export const announcements = pgTable(
  "announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    audience: text("audience").notNull().default("todos"),
    level: text("level").notNull().default("info"),
    startsAt: timestamp("starts_at", { withTimezone: true }).defaultNow().notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    pushSentAt: timestamp("push_sent_at", { withTimezone: true }),
    pushRecipients: integer("push_recipients"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("announcements_active_idx").on(t.startsAt, t.endsAt)],
);

export const announcementDismissals = pgTable(
  "announcement_dismissals",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => announcements.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.announcementId] })],
);

/** Registro das ações administrativas (quem fez, o quê, em qual conta). */
export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    adminId: uuid("admin_id").references(() => users.id, { onDelete: "set null" }),
    adminEmail: text("admin_email"),
    action: text("action").notNull(),
    /** Sem chave estrangeira: o histórico continua mesmo se a conta for excluída. */
    targetUserId: uuid("target_user_id"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("admin_audit_created_idx").on(t.createdAt)],
);

/* -------------------------------------------------------------------------- */
/* Central de suporte                                                          */
/* -------------------------------------------------------------------------- */

/** Solicitações à equipe: dúvidas, problemas, sugestões e elogios, com acompanhamento. */
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** duvida | problema | sugestao | elogio */
    kind: text("kind").notNull(),
    subject: sealedText("support_tickets", "subject").notNull(),
    /** aberto (aguardando a equipe) | respondido (aguardando a pessoa) | resolvido */
    status: text("status").notNull().default("aberto"),
    /** Área do app em que a dúvida ou o problema aconteceu (opcional). */
    area: text("area"),
    /** Navegador e sistema (só com a permissão da pessoa) e versão do app, para reproduzir problemas. */
    device: text("device"),
    appVersion: text("app_version"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("support_tickets_user_idx").on(t.userId, t.updatedAt), index("support_tickets_status_idx").on(t.status, t.updatedAt)],
);

export const supportMessages = pgTable(
  "support_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    /** pessoa | equipe */
    author: text("author").notNull(),
    /** Quem da equipe respondeu (some se a conta da equipe for excluída). */
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    /** Lacrado para a pessoa que abriu a solicitação, também nas respostas da equipe. */
    body: sealedText("support_messages", "body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("support_messages_ticket_idx").on(t.ticketId, t.createdAt)],
);

/** Avaliação voluntária do app (uma por pessoa, pode ser alterada). */
export const appRatings = pgTable("app_ratings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  score: smallint("score").notNull(),
  comment: protectedText("app_ratings", "comment"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/* -------------------------------------------------------------------------- */
/* Versões e incidentes                                                        */
/* -------------------------------------------------------------------------- */

/** Versões publicadas: gravadas pelo build da Vercel; a equipe pode escrever as novidades. */
export const appReleases = pgTable("app_releases", {
  id: uuid("id").primaryKey().defaultRandom(),
  commitSha: text("commit_sha").notNull().unique(),
  version: text("version").notNull(),
  title: text("title").notNull(),
  /** production | preview | local */
  environment: text("environment").notNull(),
  branch: text("branch"),
  /** Novidades em linguagem simples, mostradas na central de ajuda (opcional). */
  notes: text("notes"),
  builtAt: timestamp("built_at", { withTimezone: true }).defaultNow().notNull(),
  /** Primeira vez que esta versão foi vista respondendo em produção. */
  liveAt: timestamp("live_at", { withTimezone: true }),
});

/** Incidentes abertos e resolvidos pelo monitoramento automático (a cada execução dos agendadores). */
export const incidents = pgTable(
  "incidents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Ver IncidentKind em admin/incidents.ts. */
    kind: text("kind").notNull(),
    /** aviso | grave */
    severity: text("severity").notNull(),
    title: text("title").notNull(),
    detail: text("detail").notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("incidents_kind_idx").on(t.kind, t.resolvedAt), index("incidents_opened_idx").on(t.openedAt)],
);

/* -------------------------------------------------------------------------- */
/* Monetização (estrutura pronta, sem cobrança)                                 */
/* -------------------------------------------------------------------------- */

/** Histórico de plano de cada conta: testes, cupons, benefícios da equipe e expirações. */
export const subscriptionEvents = pgTable(
  "subscription_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** teste_iniciado | cupom_resgatado | premium_concedido | premium_removido | premium_expirado */
    event: text("event").notNull(),
    plan: text("plan").notNull(),
    premiumUntil: timestamp("premium_until", { withTimezone: true }),
    couponId: uuid("coupon_id"),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("subscription_events_user_idx").on(t.userId, t.createdAt), index("subscription_events_event_idx").on(t.event, t.createdAt)],
);

/** Cupons de benefício (dias de Premium), sem nenhum valor em dinheiro. */
export const coupons = pgTable("coupons", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  description: text("description").notNull(),
  premiumDays: integer("premium_days").notNull(),
  maxRedemptions: integer("max_redemptions"),
  redemptions: integer("redemptions").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  active: boolean("active").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const couponRedemptions = pgTable(
  "coupon_redemptions",
  {
    couponId: uuid("coupon_id")
      .notNull()
      .references(() => coupons.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.couponId, t.userId] })],
);

/** O que cada plano inclui (ajustável pela equipe; as funções gratuitas de hoje nunca saem do Free). */
export const planEntitlements = pgTable(
  "plan_entitlements",
  {
    plan: text("plan").notNull(),
    entitlement: text("entitlement").notNull(),
    enabled: boolean("enabled").notNull(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.plan, t.entitlement] })],
);

/** Erros do servidor (sem dados pessoais nem conteúdo de formulários). */
export const errorLog = pgTable(
  "error_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    source: text("source").notNull(),
    message: text("message").notNull(),
    digest: text("digest"),
    path: text("path"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("error_log_created_idx").on(t.createdAt)],
);

/** Liga e desliga funcionalidades sem novo deploy. */
export const featureFlags = pgTable("feature_flags", {
  key: text("key").primaryKey(),
  enabled: boolean("enabled").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
});

/**
 * Consumo da IA externa por pessoa e por dia (dia UTC, como a cota da Cloudflare). Guarda só
 * números: nada do conteúdo das conversas. Serve para o teto diário por pessoa.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    neurons: integer("neurons").notNull().default(0),
    requests: integer("requests").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] }), index("ai_usage_date_idx").on(t.date)],
);

/* -------------------------------------------------------------------------- */
/* Família: supervisão parental (ECA Digital)                                  */
/* -------------------------------------------------------------------------- */

/**
 * Vínculo entre um responsável e um adolescente. Só nasce pelo link enviado ao e-mail que o
 * adolescente informou como do responsável, aceito por uma conta com esse mesmo e-mail.
 */
export const guardianLinks = pgTable(
  "guardian_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teenId: uuid("teen_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    guardianId: uuid("guardian_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "ativo" ou "encerrado". */
    status: text("status").notNull().default("ativo"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Quem encerrou: "responsavel" ou "admin". */
    endedBy: text("ended_by"),
  },
  (t) => [uniqueIndex("guardian_links_pair_idx").on(t.teenId, t.guardianId), index("guardian_links_guardian_idx").on(t.guardianId)],
);

/**
 * Permissões definidas pelo responsável para a conta do adolescente. Sem linha = padrões
 * protetivos (tudo desligado): compartilhar com profissionais, conectar o Google Agenda e compras.
 */
export const teenControls = pgTable("teen_controls", {
  teenId: uuid("teen_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  allowProfessionals: boolean("allow_professionals").notNull().default(false),
  allowGoogleCalendar: boolean("allow_google_calendar").notNull().default(false),
  allowPurchases: boolean("allow_purchases").notNull().default(false),
  /** Aviso de tempo de uso por dia (minutos); vazio = sem aviso. Não bloqueia o app. */
  dailyLimitMin: integer("daily_limit_min"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  updatedBy: uuid("updated_by"),
});

/** Histórico do que foi feito na supervisão (visível ao responsável e ao adolescente). */
export const familyEvents = pgTable(
  "family_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    teenId: uuid("teen_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id"),
    action: text("action").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("family_events_teen_idx").on(t.teenId, t.createdAt)],
);

/** Minutos de uso por dia (só de menores de 18, para o total que o responsável vê). */
export const usageMinutes = pgTable(
  "usage_minutes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    minutes: integer("minutes").notNull().default(0),
    lastPingAt: timestamp("last_ping_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] })],
);

/** Uma etapa do diagnóstico da IA externa (conexão, conversa, ferramentas, visão...). */
export type AiDiagnosticStep = { key: string; label: string; ok: boolean; detail: string; latencyMs?: number; neurons?: number };

/**
 * Diagnósticos da IA externa feitos pela administração (painel ou rota protegida), sempre com
 * dados fictícios: guardam o resultado de cada etapa e o consumo, para conferência no painel.
 */
export const aiDiagnostics = pgTable(
  "ai_diagnostics",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    kind: text("kind").notNull(),
    source: text("source").notNull(),
    ok: boolean("ok").notNull(),
    neurons: integer("neurons").notNull().default(0),
    steps: jsonb("steps").$type<AiDiagnosticStep[]>().notNull().default(sql`'[]'::jsonb`),
  },
  (t) => [index("ai_diagnostics_created_idx").on(t.createdAt)],
);

/** Consumo de serviços externos por dia (IA, e-mail, notificações, APIs). */
export const apiUsage = pgTable(
  "api_usage",
  {
    date: date("date", { mode: "string" }).notNull(),
    service: text("service").notNull(),
    metric: text("metric").notNull(),
    value: bigint("value", { mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.date, t.service, t.metric] })],
);

/** Execuções das tarefas agendadas (lembretes, resumo, limpeza). */
export const cronRuns = pgTable(
  "cron_runs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    job: text("job").notNull(),
    status: text("status").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    durationMs: integer("duration_ms"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  },
  (t) => [index("cron_runs_job_idx").on(t.job, t.startedAt)],
);

/** Trava curta por tarefa agendada: duas chamadas ao mesmo tempo não rodam em dobro. */
/**
 * Chaves de criptografia já usadas nos dados (só o identificador, nunca a chave). Uma publicação em
 * produção é barrada se faltar no servidor alguma chave que ainda abre dados (scripts/migrate.ts).
 */
export const dataKeys = pgTable("data_keys", {
  kid: text("kid").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  /** Quando a cópia de segurança desta chave foi conferida no painel. */
  backupVerifiedAt: timestamp("backup_verified_at", { withTimezone: true }),
  /** Quando deixou de haver dados cifrados com ela. */
  retiredAt: timestamp("retired_at", { withTimezone: true }),
});

export const cronLocks = pgTable("cron_locks", {
  job: text("job").primaryKey(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }).notNull(),
});
