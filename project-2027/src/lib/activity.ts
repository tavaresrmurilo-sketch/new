import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { dailyActivity, featureUsage } from "@/lib/db/schema";
import { safeErrorMessage } from "@/lib/safe-log";

/** Dia em UTC (as métricas do painel são por dia UTC). */
export function utcDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

// Evita gravar o mesmo "esteve ativo hoje" a cada página: uma vez por pessoa/dia por instância.
const seen = new Set<string>();

/** Marca que a pessoa usou o app hoje (base de DAU, MAU e retenção). Nunca lança erro. */
export async function recordActivity(userId: string, now = new Date()): Promise<void> {
  const day = utcDay(now);
  const key = `${userId}:${day}`;
  if (seen.has(key)) return;
  try {
    await db.insert(dailyActivity).values({ userId, date: day }).onConflictDoNothing();
    if (seen.size > 50_000) seen.clear();
    seen.add(key);
  } catch (error) {
    console.error("[atividade] falha ao registrar", safeErrorMessage(error));
  }
}

/** Funcionalidades acompanhadas no painel (só contagens agregadas aparecem lá). */
export const FEATURES = {
  plano_semana: "Planejar a semana (refeições)",
  refeicao: "Registrar ou planejar refeição",
  diario_alimentar: "Diário alimentar (alimentos)",
  receita: "Criar receita",
  receitas_ia: "Receitas com IA",
  agua: "Registrar água",
  habito: "Marcar hábito",
  treino_iniciado: "Iniciar treino",
  treino_concluido: "Concluir treino",
  exercicio_trocado: "Trocar exercício",
  ficha_duplicada: "Duplicar ficha",
  ficha_criada: "Cadastrar ficha (manual)",
  ficha_importada: "Importar ficha (texto, foto ou PDF)",
  ficha_cargas_atualizadas: "Atualizar cargas da ficha pelo treino",
  mobilidade: "Mobilidade e alongamento",
  sono: "Registrar sono",
  checkin: "Check-in de bem-estar",
  tarefa: "Criar tarefa",
  compromisso: "Criar compromisso",
  assistente: "Conversar com o assistente",
  exportacao: "Exportar dados",
  notificacoes: "Central de notificações",
  ajuda: "Central de ajuda (artigos)",
  suporte: "Solicitação de suporte",
  avaliacao: "Avaliar o app",
  relatorio: "Relatório semanal ou mensal",
  relatorio_pdf: "Baixar relatório em PDF",
  modo_preparo: "Modo de preparo (receitas)",
  plano_mes: "Planejar o mês (refeições)",
  lista_compartilhada: "Compartilhar lista de compras",
  ranking: "Participar do ranking",
} as const;

export type FeatureKey = keyof typeof FEATURES;

/** Conta um uso da funcionalidade (um registro por pessoa/dia/função, com contador). Nunca lança erro. */
export async function trackFeature(userId: string, feature: FeatureKey, now = new Date()): Promise<void> {
  try {
    await db
      .insert(featureUsage)
      .values({ date: utcDay(now), feature, userId, count: 1 })
      .onConflictDoUpdate({ target: [featureUsage.date, featureUsage.feature, featureUsage.userId], set: { count: sql`${featureUsage.count} + 1` } });
  } catch (error) {
    console.error("[uso] falha ao registrar", safeErrorMessage(error));
  }
}
