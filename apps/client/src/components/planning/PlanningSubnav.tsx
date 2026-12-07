import { SectionTabs } from "../ui/SectionTabs";

const planningSubnavItems = [
  { label: "Visão geral", path: "/planejamento-mensal" },
  { label: "Orçamento", path: "/planejamento-mensal/orcamento" },
  { label: "Gastos", path: "/planejamento-mensal/gastos" },
  { label: "Calendário", path: "/planejamento-mensal/calendario" },
  { label: "Objetivos", path: "/planejamento-mensal/objetivos" },
  { label: "Análises", path: "/planejamento-mensal/analises" }
] as const;

export function PlanningSubnav() {
  return <SectionTabs label="Navegação de planejamento" items={planningSubnavItems} />;
}
