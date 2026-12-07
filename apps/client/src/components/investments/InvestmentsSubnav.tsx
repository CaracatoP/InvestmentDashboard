import { SectionTabs } from "../ui/SectionTabs";

const investmentSubnavItems = [
  { label: "Visão geral", path: "/investimentos" },
  { label: "Carteira", path: "/investimentos/carteira" },
  { label: "Aportes", path: "/investimentos/aportes" },
  { label: "Dividendos", path: "/investimentos/dividendos" },
  { label: "Metas", path: "/investimentos/metas" }
] as const;

export function InvestmentsSubnav() {
  return <SectionTabs label="Navegação de investimentos" items={investmentSubnavItems} />;
}
