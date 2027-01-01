/**
 * Falhas do Google (OAuth e API do Google Agenda) traduzidas para mensagens claras. Funções puras,
 * testáveis sem rede. As mensagens aparecem em Ajustes › Integrações e nunca levam tokens.
 */

/**
 * O que o app pede: os eventos das agendas da própria pessoa. É a menor permissão que lê e grava eventos na agenda
 * principal, a única que o app usa, e a verificação do Google exige pedir só o necessário.
 */
export const OWN_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned";
/**
 * A permissão pedida até a versão 1.2.1: os eventos de todas as agendas, inclusive as compartilhadas por outras
 * pessoas. Quem conectou com ela continua conectado. Para voltar a pedi-la: GOOGLE_CALENDAR_SCOPE=todas.
 */
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

export type CalendarFailureCode =
  | "api_desativada"
  | "sem_permissao"
  | "acesso_expirado"
  | "agenda_nao_encontrada"
  | "limite"
  | "indisponivel"
  | "rede"
  | "desconhecido";

export type CalendarFailure = { code: CalendarFailureCode; message: string; transient: boolean };

export const CALENDAR_FAILURE_MESSAGE: Record<CalendarFailureCode, string> = {
  api_desativada: "A sincronização está indisponível: a API do Google Agenda não está ativa no projeto do Google Cloud do app.",
  sem_permissao: "Falta a permissão para gerenciar eventos da agenda. Toque em “Conectar de novo” e marque a permissão da agenda.",
  acesso_expirado: "O acesso ao Google expirou ou foi revogado. Toque em “Conectar de novo”.",
  agenda_nao_encontrada: "A agenda escolhida não foi encontrada na conta Google.",
  limite: "O Google limitou as solicitações por alguns minutos. A sincronização volta sozinha.",
  indisponivel: "O Google Agenda está instável no momento. A sincronização volta sozinha.",
  rede: "Não foi possível falar com o Google agora.",
  desconhecido: "O Google recusou a sincronização.",
};

function failure(code: CalendarFailureCode, transient = false): CalendarFailure {
  return { code, message: CALENDAR_FAILURE_MESSAGE[code], transient };
}

type GoogleErrorBody = {
  error?: { code?: number; status?: string; message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] } | string;
};

/** Resposta de erro da API do Google Agenda: {"error": {"code", "status", "errors": [{"reason"}], "details": [{"reason"}]}}. */
export function classifyCalendarError(status: number, body: unknown): CalendarFailure {
  const err = (body as GoogleErrorBody | null)?.error;
  const obj = typeof err === "object" && err ? err : {};
  const reasons = [...(obj.errors ?? []).map((e) => e.reason ?? ""), ...(obj.details ?? []).map((d) => d.reason ?? ""), obj.status ?? ""].map((r) => r.toLowerCase());
  const has = (...names: string[]) => names.some((n) => reasons.includes(n.toLowerCase()));
  if (has("accessNotConfigured", "SERVICE_DISABLED")) return failure("api_desativada");
  if (has("insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT")) return failure("sem_permissao");
  if (status === 429 || has("rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded", "RATE_LIMIT_EXCEEDED")) return failure("limite", true);
  if (status === 401) return failure("acesso_expirado");
  if (status === 404) return failure("agenda_nao_encontrada");
  if (status >= 500) return failure("indisponivel", true);
  if (status === 403) return failure("sem_permissao");
  return failure("desconhecido");
}

/** Erro devolvido pelo endpoint de token do Google ({"error": "invalid_grant"}...). */
export function tokenErrorMessage(error: string): string {
  if (error === "invalid_grant") return CALENDAR_FAILURE_MESSAGE.acesso_expirado;
  if (error === "invalid_client" || error === "unauthorized_client") return "A integração com o Google está com o cliente ou o segredo incorretos no servidor.";
  return "Falha ao renovar o acesso ao Google. Tente de novo mais tarde.";
}

/**
 * Com o consentimento granular do Google, a pessoa pode desmarcar a permissão da agenda. A resposta
 * de token traz os escopos concedidos ("scope"); sem a agenda, a conexão não serve para sincronizar.
 */
export function missingCalendarScope(grantedScopes: string | undefined): boolean {
  if (grantedScopes === undefined) return false;
  const granted = grantedScopes.split(/\s+/);
  return !granted.includes(CALENDAR_SCOPE) && !granted.includes(OWN_CALENDAR_SCOPE);
}
