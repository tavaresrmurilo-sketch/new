import { Bell, Gift, LifeBuoy, ListChecks, Megaphone, Moon, Sunrise } from "lucide-react";
import { AppleIcon, CalendarIcon, DropIcon, DumbbellIcon, type AppIcon } from "@/components/ui/symbols";
import type { NotificationCategory } from "@/lib/notification-categories";

export const CATEGORY_ICON: Record<NotificationCategory, AppIcon> = {
  treino: DumbbellIcon,
  alimentacao: AppleIcon,
  hidratacao: DropIcon,
  sono: Moon,
  habitos: ListChecks,
  agenda: CalendarIcon,
  resumos: Sunrise,
  suporte: LifeBuoy,
  convites: Gift,
  comunicados: Megaphone,
  sistema: Bell,
};
