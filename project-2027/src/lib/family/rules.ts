/**
 * Regras da supervisão parental (funções puras, usadas no servidor e nos testes).
 *
 * Para menores de 18 anos, a conta começa no modo mais protetivo (ECA Digital, art. 7º): tudo o
 * que compartilha dados com terceiros ou envolve dinheiro fica desligado até o responsável
 * permitir no painel da família. Algumas proteções não dependem de ninguém e nunca são ligadas
 * para menores: IA externa, metas de emagrecimento e dietas restritivas, o programa de convites e o
 * ranking com outras pessoas.
 */

export type TeenControls = {
  /** Compartilhar as fichas de treino com profissionais (link do profissional). */
  allowProfessionals: boolean;
  /** Conectar o Google Agenda (os compromissos vão para a conta Google da pessoa). */
  allowGoogleCalendar: boolean;
  /** Compras e benefícios pagos (teste do Premium, cupons e futuras compras). */
  allowPurchases: boolean;
  /** Aviso de tempo de uso por dia, em minutos (não bloqueia o app); null = sem aviso. */
  dailyLimitMin: number | null;
};

export const PROTECTIVE_DEFAULTS: TeenControls = { allowProfessionals: false, allowGoogleCalendar: false, allowPurchases: false, dailyLimitMin: null };

export type FamilyFeature = "profissionais" | "google_agenda" | "compras" | "indicacoes" | "ranking";

export const BLOCKED_MESSAGE: Record<FamilyFeature, string> = {
  profissionais: "Compartilhar suas fichas com profissionais precisa da autorização do seu responsável, no painel da família.",
  google_agenda: "Conectar o Google Agenda precisa da autorização do seu responsável, no painel da família.",
  compras: "Compras e benefícios pagos precisam da autorização do seu responsável, no painel da família.",
  indicacoes: "O programa de convites não está disponível para menores de 18 anos.",
  ranking: "O ranking é só para maiores de 18 anos.",
};

/** Adultos usam tudo; para menores, decide a permissão do responsável (convites e ranking ficam sempre desligados). */
export function featureAllowed(minor: boolean, controls: TeenControls, feature: FamilyFeature): boolean {
  if (!minor) return true;
  switch (feature) {
    case "profissionais":
      return controls.allowProfessionals;
    case "google_agenda":
      return controls.allowGoogleCalendar;
    case "compras":
      return controls.allowPurchases;
    case "indicacoes":
    case "ranking":
      return false;
  }
}

/** No máximo dois responsáveis ativos por adolescente. */
export const MAX_GUARDIANS = 2;

/** A exclusão pedida pelo responsável acontece depois deste prazo (dá para cancelar antes). */
export const DELETION_GRACE_DAYS = 7;

/** Quem pediu a exclusão precisa poder desistir dela: não sai antes de cancelar ou de ela acontecer. */
export const PENDING_DELETION = "Há uma exclusão de conta agendada por você. Cancele ou espere ela acontecer antes de";

/** Tempo de uso: quantos minutos a tela pode mandar de uma vez. */
export const USAGE_MAX_REPORT_MIN = 60;

/** Minutos informados pela tela. As versões antigas do app não informam: avisam a cada minuto. */
export function reportedMinutes(body: unknown): number {
  const minutes = body && typeof body === "object" && "minutes" in body ? body.minutes : 1;
  return typeof minutes === "number" && Number.isInteger(minutes) && minutes >= 1 ? Math.min(minutes, USAGE_MAX_REPORT_MIN) : 1;
}

/** Aviso diário entre 15 min e 10 h, em passos de 5 min; vazio ou 0 = sem aviso. */
export function parseDailyLimit(raw: unknown): number | null | "invalido" {
  if (raw === null || raw === undefined || raw === "" || raw === 0 || raw === "0") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 15 || n > 600 || n % 5 !== 0) return "invalido";
  return n;
}

const LABEL: Record<keyof Omit<TeenControls, "dailyLimitMin">, string> = {
  allowProfessionals: "compartilhar com profissionais",
  allowGoogleCalendar: "conectar o Google Agenda",
  allowPurchases: "compras e benefícios pagos",
};

/** Mudanças em linguagem simples, para o aviso ao adolescente e o histórico. */
export function describeChanges(before: TeenControls, after: TeenControls): string[] {
  const out: string[] = [];
  for (const key of Object.keys(LABEL) as Array<keyof typeof LABEL>) {
    if (before[key] !== after[key]) out.push(`${after[key] ? "liberou" : "desligou"} ${LABEL[key]}`);
  }
  if (before.dailyLimitMin !== after.dailyLimitMin) {
    out.push(after.dailyLimitMin ? `definiu o aviso de tempo de uso em ${after.dailyLimitMin} min por dia` : "tirou o aviso de tempo de uso");
  }
  return out;
}

/** "an•••@exemplo.com": mostra o suficiente para reconhecer, sem expor o endereço inteiro. */
export function maskGuardianEmail(email: string): string {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 2)}•••@${domain}`;
}

/** "35 min", "1 h", "2 h 10 min". */
export function formatMinutes(total: number): string {
  const n = Math.max(0, Math.round(total));
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Proteções que valem para toda conta de menor e não dependem do responsável (mostradas no painel). */
export const FIXED_PROTECTIONS: ReadonlyArray<{ title: string; text: string }> = [
  {
    title: "Assistente no modo básico",
    text: "As conversas não são enviadas a serviços externos de inteligência artificial; o assistente responde com as regras do próprio app.",
  },
  {
    title: "Sem metas de emagrecimento nem dietas restritivas",
    text: "Objetivos de perda de peso, contagem de calorias e jejum não aparecem. Pedidos assim, ou sobre remédios para emagrecer e anabolizantes, recebem uma resposta segura que orienta conversar com os responsáveis e com um profissional de saúde.",
  },
  {
    title: "Programa de convites desligado",
    text: "Menores não participam do programa de indicações e não geram recompensas para quem convidou.",
  },
  {
    title: "Fora do ranking",
    text: "Menores somam os próprios pontos, mas não entram no ranking, não veem o de outras pessoas e não são comparados com ninguém.",
  },
  {
    title: "Sem anúncios e sem perfil para publicidade",
    text: "O app não mostra propaganda, não vende dados e não tem conversa entre usuários.",
  },
];
