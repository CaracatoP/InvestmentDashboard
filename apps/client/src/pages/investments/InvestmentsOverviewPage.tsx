import { useEffect } from "react";
import { Link } from "react-router-dom";
import { InvestmentPlanningBridge } from "../../components/investments/InvestmentPlanningBridge";
import { InvestmentsSubnav } from "../../components/investments/InvestmentsSubnav";
import { PageHeader } from "../../components/ui/PageHeader";
import { useInvestmentStore } from "../../stores/useInvestmentStore";
import { formatCurrency, formatPercentage } from "../../utils/formatters";

export default function InvestmentsOverviewPage() {
  const portfolio = useInvestmentStore((state) => state.portfolio);
  const loadWorkspace = useInvestmentStore((state) => state.loadWorkspace);

  useEffect(() => {
    void loadWorkspace(["portfolio"]);
  }, [loadWorkspace]);

  const positions = (portfolio?.assets ?? [])
    .filter((asset) => asset.hasPosition)
    // Same rule as the server dashboard: no quote means the position counts at cost.
    .map((asset) => ({ ...asset, value: asset.currentValue ?? asset.investedValue }))
    .sort((left, right) => right.value - left.value);
  const total = positions.reduce((sum, asset) => sum + asset.value, 0);
  const invested = positions.reduce((sum, asset) => sum + asset.investedValue, 0);
  const result = total - invested;

  return (
    <div>
      <PageHeader
        title="Investimentos"
        description="Quanto cada posição pesa e quanto rendeu sobre o custo."
        actions={<Link to="/operacoes" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink hover:bg-accent/90">Lançar operação</Link>}
      />
      <InvestmentsSubnav />

      {!portfolio ? (
        <p role="status" className="mb-4 rounded-xl border border-line bg-panel p-5 text-sm text-muted">Carregando posições…</p>
      ) : positions.length === 0 ? (
        <p className="mb-4 rounded-xl border border-line bg-panel p-5 text-sm text-muted">Nenhuma posição ainda. Lance uma compra em Operações.</p>
      ) : (
        <section aria-label="Posições" className="mb-4 rounded-xl border border-line bg-panel shadow-soft">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line p-5">
            <div>
              <p className="text-sm text-muted">Valor em ativos</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-ink sm:text-4xl">{formatCurrency(total)}</p>
            </div>
            <p className="text-sm text-muted">
              Investido {formatCurrency(invested)}, resultado{" "}
              <span className={`font-semibold ${result < 0 ? "text-rose" : "text-accent"}`}>{formatCurrency(result)}</span>
            </p>
          </div>
          <ul className="divide-y divide-line/70">
            {positions.map((asset) => {
              const weight = total > 0 ? (asset.value / total) * 100 : 0;
              return (
                <li key={asset.ticker}>
                  <Link to={`/ativos/${asset.ticker}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 hover:bg-elevated/60 md:grid-cols-[12rem_minmax(0,1fr)_9rem_8rem]">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink">{asset.ticker}</span>
                      <span className="block truncate text-xs text-muted">{asset.name}</span>
                    </span>
                    <span className="order-last col-span-2 flex items-center gap-3 md:order-none md:col-span-1">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-elevated" aria-hidden="true"><span className="block h-full bg-aqua" style={{ width: `${weight}%` }} /></span>
                      <span className="w-14 text-right text-xs tabular-nums text-muted">{formatPercentage(weight)}</span>
                    </span>
                    <span className="text-right text-sm font-semibold tabular-nums text-ink">{formatCurrency(asset.value)}</span>
                    <span className={`hidden text-right text-sm tabular-nums md:block ${asset.profit === null ? "text-muted" : asset.profit < 0 ? "text-rose" : "text-accent"}`}>
                      {asset.profit === null ? "Sem cotação" : formatCurrency(asset.profit)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <InvestmentPlanningBridge />
    </div>
  );
}
