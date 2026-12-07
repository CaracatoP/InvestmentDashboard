import { ChevronDown, RefreshCw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/ui/PageHeader";
import { refreshMarketData } from "../services/api";
import { useInvestmentStore } from "../stores/useInvestmentStore";
import type { Asset } from "../types/investments";
import { formatCurrency, formatPercentage, formatQuantity } from "../utils/formatters";

const positionFilters = ["Com posicao", "Todos", "Sem posicao", "Com erro de cotacao"];
const quoteStatusFilters = ["Todos", "Atualizada", "Fallback", "Indisponivel", "Erro"];
import { EmptyState } from "../components/ui/Responsive";
import { ProgressBar } from "../components/ui/ProgressBar";

function hasPosition(asset: Asset) {
  return asset.hasPosition ?? asset.quantity > 0;
}

function hasValidPrice(asset: Asset) {
  return typeof asset.currentPrice === "number" && Number.isFinite(asset.currentPrice) && asset.currentPrice > 0;
}

function hasQuoteIssue(asset: Asset) {
  return hasPosition(asset) && (!hasValidPrice(asset) || ["unavailable", "unsupported", "error", "failed"].includes(asset.priceStatus ?? ""));
}

function formatNullableCurrency(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? formatCurrency(value) : "Indisponivel";
}

function formatNullablePercentage(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? formatPercentage(value) : "Indisponivel";
}

function metricClass(value: number | null | undefined) {
  if (!value) return "text-muted";
  return value > 0 ? "text-accent" : "text-rose";
}

function quoteStatusLabel(status?: string) {
  const labels: Record<string, string> = {
    updated: "Atualizada",
    success: "Atualizada",
    stale: "Fallback",
    unavailable: "Indisponivel",
    unsupported: "Nao suportada",
    error: "Erro",
    failed: "Erro"
  };

  return labels[status ?? ""] ?? "Indisponivel";
}

function quoteStatusMatches(asset: Asset, filter: string) {
  if (filter === "Todos") return true;
  const status = asset.priceStatus ?? "unavailable";
  if (filter === "Atualizada") return ["updated", "success"].includes(status);
  if (filter === "Fallback") return status === "stale";
  if (filter === "Indisponivel") return ["unavailable", "unsupported"].includes(status) || !hasValidPrice(asset);
  if (filter === "Erro") return ["error", "failed"].includes(status);
  return true;
}

const controlClass = "h-11 w-full min-w-0 rounded-lg border border-line bg-panel px-3 text-base text-ink outline-none transition focus:border-accent sm:text-sm";

export function PortfolioPage() {
  const portfolio = useInvestmentStore((state) => state.portfolio);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Todas");
  const [positionFilter, setPositionFilter] = useState("Com posicao");
  const [quoteStatusFilter, setQuoteStatusFilter] = useState("Todos");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState("");

  const activePositions = useMemo(() => (portfolio?.assets ?? []).filter(hasPosition), [portfolio?.assets]);
  const pricedPositions = useMemo(() => activePositions.filter(hasValidPrice), [activePositions]);
  const positionsWithQuoteIssue = useMemo(() => (portfolio?.assets ?? []).filter(hasQuoteIssue), [portfolio?.assets]);
  const categories = useMemo(() => {
    const values = portfolio?.assets.map((asset) => asset.categoryLabel ?? asset.category) ?? [];
    return ["Todas", ...Array.from(new Set(values))];
  }, [portfolio?.assets]);

  const summary = useMemo(() => {
    const invested = activePositions.reduce((total, asset) => total + asset.investedValue, 0);
    // Posição sem cotação conta pelo custo, como no dashboard.
    const current = activePositions.reduce((total, asset) => total + (hasValidPrice(asset) ? (asset.currentValue ?? 0) : asset.investedValue), 0);
    const profit = pricedPositions.reduce((total, asset) => total + (asset.unrealizedProfit ?? asset.profit ?? 0), 0);

    return {
      invested,
      current,
      profit,
      profitability: invested > 0 ? (profit / invested) * 100 : 0,
      activeCount: activePositions.length,
      unavailableCount: positionsWithQuoteIssue.length
    };
  }, [activePositions, positionsWithQuoteIssue.length, pricedPositions]);

  const filteredAssets = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return (portfolio?.assets ?? []).filter((asset) => {
      const matchesSearch =
        asset.ticker.toLowerCase().includes(normalizedSearch) || asset.name.toLowerCase().includes(normalizedSearch);
      const matchesCategory = category === "Todas" || (asset.categoryLabel ?? asset.category) === category;
      const matchesPosition =
        positionFilter === "Todos" ||
        (positionFilter === "Com posicao" && hasPosition(asset)) ||
        (positionFilter === "Sem posicao" && !hasPosition(asset)) ||
        (positionFilter === "Com erro de cotacao" && hasQuoteIssue(asset));
      return matchesSearch && matchesCategory && matchesPosition && quoteStatusMatches(asset, quoteStatusFilter);
    });
  }, [category, portfolio?.assets, positionFilter, quoteStatusFilter, search]);

  const lastPriceAt = portfolio?.assets
    .map((asset) => asset.lastPriceAt)
    .filter(Boolean)
    .sort()
    .at(-1);

  async function handleRefresh() {
    if (isRefreshing) return;

    setIsRefreshing(true);
    setRefreshFeedback("");

    try {
      const result = await refreshMarketData();
      const refreshedAt = new Date(result.refreshedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      setRefreshFeedback(`${result.updated} ativos atualizados · ${result.failed + result.unsupported} cotacoes indisponiveis · ultima atualizacao as ${refreshedAt}`);
    } catch (error) {
      setRefreshFeedback(error instanceof Error ? `Falha ao atualizar: ${error.message}` : "Falha ao atualizar cotacoes.");
    } finally {
      setIsRefreshing(false);
    }
  }

  if (!portfolio) {
    return <div className="rounded-lg border border-line bg-panel p-6 text-sm text-muted">Carregando carteira...</div>;
  }

  const emptyMessage =
    portfolio.assets.length === 0
      ? "Nenhum ativo cadastrado."
      : activePositions.length === 0 && positionFilter === "Com posicao"
        ? "Voce tem ativos cadastrados, mas nenhuma posicao na carteira. Cadastre uma compra para aparecer aqui."
        : positionsWithQuoteIssue.length > 0 && filteredAssets.length === 0 && quoteStatusFilter !== "Todos"
          ? "Nenhuma cotacao encontrada para este filtro."
          : "Nenhum resultado para os filtros selecionados.";

  return (
    <div>
      <PageHeader
        title="Carteira"
        description="Suas posições, o quanto cada uma pesa e o resultado sobre o preço médio."
        actions={
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm text-ink transition hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""} />
            {isRefreshing ? "Atualizando" : "Atualizar cotações"}
          </button>
        }
      />

      <section className="mb-4 grid gap-x-8 gap-y-4 rounded-xl border border-line bg-panel p-5 shadow-soft sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="text-sm text-muted">Valor atual</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">{formatCurrency(summary.current)}</p>
          <p className="mt-1 text-xs text-muted">{summary.activeCount} posições ativas</p>
        </div>
        <div>
          <p className="text-sm text-muted">Investido</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{formatCurrency(summary.invested)}</p>
        </div>
        <div>
          <p className="text-sm text-muted">Resultado sem dividendos</p>
          <p className={`mt-1 text-xl font-semibold tabular-nums ${metricClass(summary.profit)}`}>{formatCurrency(summary.profit)}</p>
          <p className="mt-1 text-xs text-muted">{formatPercentage(summary.profitability)}</p>
        </div>
      </section>

      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_12rem_12rem_12rem]">
        <label className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} className={`${controlClass} pl-9`} placeholder="Buscar por nome ou ticker" aria-label="Buscar por nome ou ticker" />
        </label>
        <select value={category} onChange={(event) => setCategory(event.target.value)} className={controlClass} aria-label="Categoria">
          {categories.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select value={positionFilter} onChange={(event) => setPositionFilter(event.target.value)} className={controlClass} aria-label="Posição">
          {positionFilters.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select value={quoteStatusFilter} onChange={(event) => setQuoteStatusFilter(event.target.value)} className={controlClass} aria-label="Situação da cotação">
          {quoteStatusFilters.map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      <p className="mb-3 text-xs text-muted" aria-live="polite">
        {refreshFeedback || `Última cotação: ${lastPriceAt ? new Date(lastPriceAt).toLocaleString("pt-BR") : "indisponível"}`}
        {summary.unavailableCount > 0 ? ` · ${summary.unavailableCount} sem cotação (contadas pelo custo)` : ""}
      </p>

      {filteredAssets.length === 0 ? (
        <EmptyState>{emptyMessage}</EmptyState>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel shadow-soft">
          {filteredAssets.map((asset) => {
            const weight = asset.weightPercent ?? asset.portfolioWeight;
            const priced = hasValidPrice(asset);
            const details: Array<[string, string]> = [
              ["Preço atual", priced ? formatCurrency(asset.currentPrice ?? 0) : "Indisponível"],
              ["Investido", formatCurrency(asset.totalInvested ?? asset.investedValue)],
              ["Dividendos", formatCurrency(asset.dividendsReceived)],
              ["Dividend yield", formatPercentage(asset.dividendYield)],
              ["Yield on cost", formatPercentage(asset.yieldOnCost ?? 0)],
              ["Cotação", quoteStatusLabel(asset.priceStatus)]
            ];

            return (
              <li key={asset.ticker}>
                <details className="group">
                  <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 px-4 py-4 transition hover:bg-elevated/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_9rem_auto]">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">{asset.ticker}</p>
                      <p className="truncate text-xs text-muted">{formatQuantity(asset.quantity)} × {formatCurrency(asset.averagePrice)}</p>
                    </div>
                    <div className="hidden min-w-0 sm:block">
                      <div className="mb-1 flex justify-between gap-2 text-xs text-muted">
                        <span className="truncate">{asset.categoryLabel ?? asset.category}</span>
                        <span className="tabular-nums">{formatPercentage(weight)}</span>
                      </div>
                      <ProgressBar value={weight} tone="blue" />
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-medium text-ink">{formatCurrency(priced ? (asset.currentValue ?? 0) : asset.investedValue)}</p>
                      <p className={`text-xs ${priced ? metricClass(asset.unrealizedProfit ?? asset.profit) : "text-amber"}`}>
                        {priced ? `${formatNullableCurrency(asset.unrealizedProfit ?? asset.profit)} (${formatNullablePercentage(asset.profitabilityPercent ?? asset.returnPercentage)})` : "sem cotação"}
                      </p>
                    </div>
                    <ChevronDown size={16} className="text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="border-t border-line bg-elevated/30 px-4 py-4">
                    <p className="mb-3 text-sm text-muted">{asset.name} · {asset.categoryLabel ?? asset.category} · peso {formatPercentage(weight)}</p>
                    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                      {details.map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-xs text-muted">{label}</dt>
                          <dd className="font-medium tabular-nums text-ink">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <Link to={`/ativos/${asset.ticker}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline">
                      Abrir {asset.ticker}
                    </Link>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
