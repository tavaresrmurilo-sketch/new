"use server";

import { revalidatePath } from "next/cache";
import { done, fail, type ActionResult } from "@/lib/actions";
import { getActionContext } from "@/lib/context";
import { isNotificationCategory } from "@/lib/notification-categories";
import { markAllRead, setRead } from "@/lib/notifications";
import { isUuid } from "@/lib/validation";

/** O contador de não lidas aparece no menu e na tela Hoje (layout): atualiza tudo. */
function refresh(): void {
  revalidatePath("/", "layout");
}

export async function markAllNotificationsRead(category?: string | null): Promise<ActionResult> {
  const { user } = await getActionContext();
  const n = await markAllRead(user.id, isNotificationCategory(category) ? category : null);
  refresh();
  return done(n === 0 ? "Nada para marcar." : n === 1 ? "1 notificação marcada como lida." : `${n} notificações marcadas como lidas.`);
}

export async function setNotificationRead(id: string, read: boolean): Promise<ActionResult> {
  const { user } = await getActionContext();
  if (!isUuid(id)) return fail("Notificação inválida.");
  if (!(await setRead(user.id, id, Boolean(read)))) return fail("Notificação não encontrada.");
  refresh();
  return done(read ? "Marcada como lida." : "Marcada como não lida.");
}
