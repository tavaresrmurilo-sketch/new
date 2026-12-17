import { Bell, CalendarDays, Dumbbell, Gift, GlassWater, LifeBuoy, ListChecks, Megaphone, Moon, Sunrise, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { NotificationCategory } from "@/lib/notification-categories";

export const CATEGORY_ICON: Record<NotificationCategory, LucideIcon> = {
  treino: Dumbbell,
  alimentacao: UtensilsCrossed,
  hidratacao: GlassWater,
  sono: Moon,
  habitos: ListChecks,
  agenda: CalendarDays,
  resumos: Sunrise,
  suporte: LifeBuoy,
  convites: Gift,
  comunicados: Megaphone,
  sistema: Bell,
};
