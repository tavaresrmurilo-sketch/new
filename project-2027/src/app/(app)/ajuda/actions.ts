"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { trackFeature } from "@/lib/activity";
import { done, fail, parse, type ActionResult } from "@/lib/actions";
import { getActionContext } from "@/lib/context";
import { appVersion } from "@/lib/env";
import { addPersonMessage, createTicket, resolveTicket, saveRating } from "@/lib/support";
import { describeDevice, isSupportArea, SUPPORT_KINDS, SUPPORT_LIMITS, type SupportKind } from "@/lib/support-options";
import { checkbox, isUuid } from "@/lib/validation";

const ticketSchema = z.object({
  kind: z.enum(Object.keys(SUPPORT_KINDS) as [SupportKind, ...SupportKind[]], { error: "Escolha o tipo da solicitação." }),
  subject: z.string({ error: "Informe o assunto." }).trim().min(3, { error: "O assunto precisa de pelo menos 3 caracteres." }).max(SUPPORT_LIMITS.subjectMax, { error: `Assunto com até ${SUPPORT_LIMITS.subjectMax} caracteres.` }),
  body: z
    .string({ error: "Escreva a mensagem." })
    .trim()
    .min(SUPPORT_LIMITS.bodyMin, { error: `Conte um pouco mais (pelo menos ${SUPPORT_LIMITS.bodyMin} caracteres).` })
    .max(SUPPORT_LIMITS.bodyMax, { error: `Mensagem com até ${SUPPORT_LIMITS.bodyMax} caracteres.` }),
  area: z.string().optional().nullable(),
});

export async function createSupportTicket(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(ticketSchema, { kind: formData.get("kind"), subject: formData.get("subject"), body: formData.get("body"), area: formData.get("area") });
  if (!parsed.ok) return fail(parsed.error);
  // Aparelho e navegador só com a permissão da pessoa (ajudam a reproduzir problemas).
  const device = checkbox(formData, "includeDevice") ? describeDevice((await headers()).get("user-agent")) : null;
  const result = await createTicket(user.id, {
    kind: parsed.data.kind,
    subject: parsed.data.subject,
    body: parsed.data.body,
    area: isSupportArea(parsed.data.area) ? parsed.data.area : null,
    device,
    appVersion: appVersion(),
  });
  if (!result.ok) return fail(result.error);
  await trackFeature(user.id, "suporte");
  revalidatePath("/ajuda", "layout");
  redirect(`/ajuda/solicitacoes/${result.data.id}?nova=1`);
}

const messageSchema = z
  .string({ error: "Escreva a mensagem." })
  .trim()
  .min(2, { error: "Escreva a mensagem." })
  .max(SUPPORT_LIMITS.bodyMax, { error: `Mensagem com até ${SUPPORT_LIMITS.bodyMax} caracteres.` });

export async function replySupportTicket(ticketId: string, formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  if (!isUuid(ticketId)) return fail("Solicitação não encontrada.");
  const parsed = parse(messageSchema, formData.get("body"));
  if (!parsed.ok) return fail(parsed.error);
  const result = await addPersonMessage(user.id, ticketId, parsed.data);
  if (!result.ok) return fail(result.error);
  revalidatePath(`/ajuda/solicitacoes/${ticketId}`);
  return done("Mensagem enviada. A equipe vai responder por aqui.");
}

export async function resolveSupportTicket(ticketId: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  if (!isUuid(ticketId)) return fail("Solicitação não encontrada.");
  const result = await resolveTicket(user.id, ticketId);
  if (!result.ok) return fail(result.error);
  revalidatePath(`/ajuda/solicitacoes/${ticketId}`);
  return done("Solicitação marcada como resolvida.");
}

const ratingSchema = z.object({
  score: z.coerce.number({ error: "Escolha de 1 a 5 estrelas." }).int().min(1, { error: "Escolha de 1 a 5 estrelas." }).max(5, { error: "Escolha de 1 a 5 estrelas." }),
  comment: z.string().trim().max(SUPPORT_LIMITS.commentMax, { error: `Comentário com até ${SUPPORT_LIMITS.commentMax} caracteres.` }).optional().nullable(),
});

export async function saveAppRating(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(ratingSchema, { score: formData.get("score"), comment: formData.get("comment") });
  if (!parsed.ok) return fail(parsed.error);
  await saveRating(user.id, parsed.data.score, parsed.data.comment || null);
  await trackFeature(user.id, "avaliacao");
  revalidatePath("/ajuda");
  return done("Obrigado pela avaliação!");
}
