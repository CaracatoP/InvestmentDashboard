import { useEffect, useState } from "react";
import { InvestmentsSubnav } from "../../components/investments/InvestmentsSubnav";
import { GoalsPage } from "../GoalsPage";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { useWorkspaceInvalidation } from "../../hooks/useWorkspaceInvalidation";
import { monthlyPlanningApi } from "../../services/api";
import type { MonthlyPlanningOverview } from "../../types/management";
import { formatCents, formatPercentage } from "../../utils/formatters";

export default function InvestmentContributionGoalsPage() {
  const [overview, setOverview] = useState<MonthlyPlanningOverview | null>(null);

  async function loadCurrentOverview() {
    const now = new Date();
    setOverview(await monthlyPlanningApi.overview(now.getFullYear(), now.getMonth() + 1).catch(() => null));
  }

  useEffect(() => {
    void loadCurrentOverview();
  }, []);

  useWorkspaceInvalidation(["monthlyPlanning"], () => loadCurrentOverview());

  return (
    <div>
      <InvestmentsSubnav />
      <GoalsPage />
      <h2 className="mb-3 mt-8 text-base font-semibold text-ink">Meta de aporte do mês</h2>
      {overview ? (
        <>
          <section className="rounded-xl border border-line bg-panel p-4 shadow-soft">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="font-medium text-ink">{formatCents(overview.summary.contributedThisMonthInCents)} de {formatCents(overview.summary.monthlyContributionGoalInCents)}</span>
              <span className="text-muted">{formatPercentage(overview.summary.contributionGoalPercent)}</span>
            </div>
            <ProgressBar value={Math.min(overview.summary.contributionGoalPercent, 100)} tone={overview.summary.contributionGoalPercent >= 100 ? "green" : "blue"} />
          </section>
        </>
      ) : (
        <p className="rounded-xl border border-line bg-panel p-4 text-sm text-muted">Carregando meta de aporte...</p>
      )}
    </div>
  );
}
