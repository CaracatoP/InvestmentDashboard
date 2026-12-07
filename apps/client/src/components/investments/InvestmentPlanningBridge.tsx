import { useEffect, useState } from "react";
import { useWorkspaceInvalidation } from "../../hooks/useWorkspaceInvalidation";
import type { WorkspaceCacheDomain } from "../../services/cache-invalidation";
import { monthlyPlanningApi } from "../../services/api";
import type { MonthlyPlanningOverview } from "../../types/management";
import { formatCents } from "../../utils/formatters";

const investmentBridgeDomains: WorkspaceCacheDomain[] = ["monthlyPlanning", "dashboard", "portfolio", "operations", "cashBoxes", "contributions", "dividends"];

export function InvestmentPlanningBridge() {
  const [overview, setOverview] = useState<MonthlyPlanningOverview | null>(null);

  async function loadCurrentOverview() {
    const now = new Date();
    setOverview(await monthlyPlanningApi.overview(now.getFullYear(), now.getMonth() + 1).catch(() => null));
  }

  useEffect(() => {
    void loadCurrentOverview();
  }, []);

  useWorkspaceInvalidation(investmentBridgeDomains, () => loadCurrentOverview());

  if (!overview) return null;

  const { summary, investmentSummary } = overview;
  const rows = [
    ["Livre para investir", summary.availableToInvestInCents],
    ["Planejado para investir", summary.plannedInvestmentsInCents],
    ["Aportes em ativos", investmentSummary.assetContributionsThisMonthInCents],
    ["Caixinhas no mês", investmentSummary.cashBoxContributionsThisMonthInCents],
    ["Meta de aporte", summary.monthlyContributionGoalInCents],
    ["Falta para a meta", summary.contributionGoalRemainingInCents]
  ] as const;

  return (
    <section aria-label="Aportes deste mês" className="mb-4 rounded-xl border border-line bg-panel p-5 shadow-soft">
      <h2 className="text-base font-semibold text-ink">Este mês</h2>
      <dl className="mt-2 grid gap-x-10 sm:grid-cols-2">
        {rows.map(([label, cents]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 border-b border-line/70 py-2.5 text-sm">
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums text-ink">{formatCents(cents)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
