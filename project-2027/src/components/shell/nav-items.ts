import { Bell, Gift, LifeBuoy, MessageCircle, Moon, Settings, Trophy } from "lucide-react";
import type { ComponentType } from "react";
import { NavAppleIcon, NavCalendarIcon, NavDumbbellIcon, NavHomeIcon } from "@/components/ui/symbols";

export type NavItem = { href: string; label: string; icon: ComponentType<{ className?: string }> };

export const NAV_ITEMS: NavItem[] = [
  { href: "/hoje", label: "Hoje", icon: NavHomeIcon },
  { href: "/agenda", label: "Agenda", icon: NavCalendarIcon },
  { href: "/treino", label: "Treino", icon: NavDumbbellIcon },
  { href: "/nutricao", label: "Nutrição", icon: NavAppleIcon },
  { href: "/evolucao", label: "Evolução", icon: Trophy },
  { href: "/recuperacao", label: "Recuperação", icon: Moon },
  { href: "/assistente", label: "Assistente", icon: MessageCircle },
  { href: "/notificacoes", label: "Notificações", icon: Bell },
  { href: "/convites", label: "Convidar amigos", icon: Gift },
  { href: "/ajuda", label: "Ajuda", icon: LifeBuoy },
  { href: "/ajustes", label: "Ajustes", icon: Settings },
];

/** Itens fixos da barra inferior no celular (o restante fica em "Mais"). */
export const BOTTOM_ITEMS = ["/hoje", "/treino", "/nutricao", "/agenda"];

/** Texto do contador de não lidas (até "99+"). */
export function unreadLabel(n: number): string {
  return n > 99 ? "99+" : String(n);
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
