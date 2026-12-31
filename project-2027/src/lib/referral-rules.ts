import { APP_NAME } from "@/lib/brand";

/**
 * Regras das indicações (puras, sem banco): formato do código, variações do mesmo e-mail e quando
 * um convite passa a valer. Proporcionais ao que se ganha: só conquistas, nada de dinheiro ou plano.
 */

/** 32 símbolos sem os que se confundem (I, O, 0 e 1): 256 é múltiplo de 32, sem viés no sorteio. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const REFERRAL_CODE_LENGTH = 8;

export const REFERRAL_RULES = {
  /** O convite vale quando a pessoa conclui a configuração inicial e usa o app em 2 dias diferentes... */
  activeDays: 2,
  /** ...nos primeiros 14 dias depois do cadastro. Depois disso, um convite ainda pendente não vale mais. */
  windowDays: 14,
  /** Muitos cadastros da mesma rede com o mesmo convite não contam (máximo em 30 dias). */
  perNetworkPer30Days: 3,
  /** Máximo de cadastros que contam por convite em 24 horas. */
  perReferrerPerDay: 5,
} as const;

/** Conquistas por convites que valeram (sem XP: convidar não pode virar obrigação). */
export const INVITE_MILESTONES = [
  { key: "convite_1", target: 1, title: "Primeiro convite", description: "Uma pessoa que você convidou começou a usar o app." },
  { key: "convite_3", target: 3, title: "Trouxe a turma", description: "Três pessoas que você convidou começaram a usar o app." },
  { key: "convite_10", target: 10, title: "Embaixador da saúde", description: "Dez pessoas que você convidou começaram a usar o app." },
] as const;

export const REASON_LABELS: Record<string, string> = {
  menor_de_idade: "Cadastro de menor de 18 anos: o programa de convites não vale para menores.",
  sem_uso: "A conta não foi usada em 2 dias diferentes nas duas primeiras semanas.",
  mesma_rede: "Muitos cadastros da mesma rede com o mesmo convite.",
  limite_diario: "Mais de 5 cadastros no mesmo dia com o mesmo convite.",
  propria_conta: "O e-mail da conta nova é uma variação do e-mail de quem convidou.",
  conta_teste: "Conta de teste.",
};

/** Código a partir de bytes aleatórios (um símbolo por byte). */
export function referralCodeFrom(bytes: Uint8Array): string {
  if (bytes.length < REFERRAL_CODE_LENGTH) throw new Error("Bytes insuficientes para o código.");
  let code = "";
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++) code += ALPHABET[bytes[i]! % ALPHABET.length];
  return code;
}

/** Código digitado ou vindo do link: maiúsculas, sem espaços ou hífens; null se não tem o formato. */
export function normalizeReferralCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase().replace(/[\s-]/g, "");
  return new RegExp(`^[${ALPHABET}]{${REFERRAL_CODE_LENGTH}}$`).test(code) ? code : null;
}

/**
 * Identidade de um e-mail para comparar variações: sem "+etiqueta", e sem pontos no Gmail
 * (joao.silva+x@gmail.com e joaosilva@googlemail.com são a mesma caixa de entrada).
 */
export function emailIdentity(email: string): string {
  const [rawLocal = "", rawDomain = ""] = email.trim().toLowerCase().split("@");
  const domain = rawDomain === "googlemail.com" ? "gmail.com" : rawDomain;
  let local = rawLocal.split("+")[0] ?? "";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

export type ReferralDecision = { status: "pendente" | "valida" | "invalida"; reason?: string };

/** Situação de um convite pendente: vale com uso real; sem uso no prazo, não vale mais. */
export function decideReferral(input: { createdAt: Date; now: Date; onboarded: boolean; activeDays: number }): ReferralDecision {
  if (input.onboarded && input.activeDays >= REFERRAL_RULES.activeDays) return { status: "valida" };
  const deadline = input.createdAt.getTime() + REFERRAL_RULES.windowDays * 86_400_000;
  if (input.now.getTime() > deadline) return { status: "invalida", reason: "sem_uso" };
  return { status: "pendente" };
}

/** Mensagem pronta para compartilhar o convite (WhatsApp, Telegram, copiar). */
export function inviteMessage(link: string): string {
  return `Estou usando o ${APP_NAME} para organizar treinos, alimentação, água, sono e hábitos. É grátis! Entra pelo meu convite: ${link}`;
}
