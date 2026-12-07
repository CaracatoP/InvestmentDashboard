import {
  BarChart3,
  Bot,
  CalendarDays,
  ClipboardList,
  Landmark,
  History,
  LayoutDashboard,
  ListChecks,
  Settings,
  WalletCards
} from "lucide-react";

export const navigationItems = [
  { group: "Visão", label: "Dashboard", path: "/", icon: LayoutDashboard },
  { group: "Visão", label: "Planejamento", path: "/planejamento-mensal", icon: CalendarDays },
  { group: "Carteira", label: "Investimentos", path: "/investimentos", icon: WalletCards },
  { group: "Carteira", label: "Ativos", path: "/ativos", icon: ClipboardList },
  { group: "Carteira", label: "Operações", path: "/operacoes", icon: ListChecks },
  { group: "Carteira", label: "Caixinhas", path: "/caixinhas", icon: Landmark },
  { group: "Ferramentas", label: "Projeções", path: "/projecoes", icon: BarChart3 },
  { group: "Ferramentas", label: "Histórico", path: "/historico", icon: History },
  { group: "Ferramentas", label: "Assistente IA", path: "/assistente", icon: Bot },
  { group: "Ferramentas", label: "Configurações", path: "/configuracoes", icon: Settings }
] as const;
