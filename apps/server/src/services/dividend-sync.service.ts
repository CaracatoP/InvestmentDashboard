import { runWithAuthContext } from "../auth/auth-context";
import { createDividend, listAllActiveAssetsForMarketData, listAssets, listDividends, listOperations } from "../repositories/investment.repository";
import type { OperationRecord } from "../types/investment";
import { getTickerProfile, normalizeTicker } from "./ticker.service";

const DAY_MS = 86_400_000;
const dateKey = (value: string | Date) => new Date(value).toISOString().slice(0, 10);

export interface ProventEvent {
  exDate: string;
  amountPerShare: number;
}

export type FetchProvents = (ticker: string) => Promise<ProventEvent[]>;

// shortcut: unofficial Yahoo endpoint (ex-date and gross value only), swap for a paid provider if it breaks.
export const fetchYahooProvents = async (ticker: string, range = "6mo"): Promise<ProventEvent[]> => {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}.SA?range=${range}&interval=1d&events=div`;
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Yahoo responded ${response.status}`);
  const body = (await response.json()) as { chart?: { result?: Array<{ events?: { dividends?: Record<string, { date: number; amount: number }> } }> } };
  return Object.values(body.chart?.result?.[0]?.events?.dividends ?? {})
    .filter((event) => event.amount > 0 && event.date > 0)
    .map((event) => ({ exDate: dateKey(new Date(event.date * 1000)), amountPerShare: event.amount }));
};

/** Shares held at the close of the day before the ex-date. */
export function quantityBefore(operations: OperationRecord[], exDate: string) {
  return operations
    .filter((operation) => dateKey(operation.date) < exDate)
    .sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime())
    .reduce((quantity, { type, quantity: amount }) => {
      if (type === "COMPRA" || type === "BONIFICACAO") return quantity + amount;
      if (type === "VENDA") return Math.max(quantity - amount, 0);
      if (type === "DESDOBRAMENTO" && amount > 0) return quantity * amount;
      if (type === "GRUPAMENTO" && amount > 0) return quantity / amount;
      return quantity;
    }, 0);
}

/** Creates "expected" dividends for the current user. Safe to run repeatedly. */
export async function syncDividends(fetchProvents: FetchProvents = fetchYahooProvents) {
  const [assets, operations, dividends] = await Promise.all([listAssets(), listOperations(), listDividends()]);
  let created = 0;
  const failed: string[] = [];

  for (const asset of assets) {
    const profile = getTickerProfile(asset);
    if (profile.market !== "b3" || !profile.supported) continue;
    const ticker = profile.internalTicker;
    const assetOperations = operations.filter((operation) => normalizeTicker(operation.assetTicker ?? "") === ticker);
    if (assetOperations.length === 0) continue;

    let events: ProventEvent[];
    try {
      events = await fetchProvents(ticker);
    } catch {
      failed.push(ticker);
      continue;
    }

    const known = dividends.filter((dividend) => normalizeTicker(dividend.assetTicker ?? "") === ticker);
    for (const event of events) {
      const quantity = quantityBefore(assetOperations, event.exDate);
      const total = Math.round(quantity * event.amountPerShare * 100) / 100;
      if (total <= 0) continue;

      const alreadyRegistered = known.some((dividend) => {
        if (dividend.exDate) return dateKey(dividend.exDate) === event.exDate;
        // Manual entries have no ex-date: treat a payment up to 45 days later as the same provent.
        const delay = new Date(dividend.paymentDate).getTime() - new Date(event.exDate).getTime();
        return delay >= 0 && delay <= 45 * DAY_MS;
      });
      if (alreadyRegistered) continue;

      try {
        await createDividend({
          assetId: asset.id,
          assetTicker: ticker,
          category: asset.category,
          type: profile.kind === "fii" ? "rendimento" : "dividendo",
          totalValue: total,
          valuePerShare: event.amountPerShare,
          amountPerShare: event.amountPerShare,
          quantityEligible: quantity,
          grossAmount: total,
          netAmount: total,
          exDate: event.exDate,
          paymentDate: event.exDate,
          receivedAt: null,
          referenceMonth: event.exDate.slice(0, 7),
          status: "expected",
          source: "yahoo",
          notes: `Importado automaticamente. Data ex: ${event.exDate.split("-").reverse().join("/")}. Valor bruto; confira a data de pagamento e o valor líquido.`
        });
        created += 1;
      } catch (error) {
        // Unique index: a concurrent run already created it.
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
  }

  return { created, failed };
}

export async function syncDividendsForAllUsers() {
  const userIds = new Set((await listAllActiveAssetsForMarketData()).map((asset) => String(asset.userId ?? "")).filter(Boolean));
  let created = 0;
  for (const userId of userIds) {
    created += (await runWithAuthContext({ userId, role: "user", channel: "web" }, () => syncDividends())).created;
  }
  return { created };
}

const monthKeyAt = (reference: Date, offset: number) => dateKey(new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth() + offset, 1))).slice(0, 7);

/**
 * Per-share forecast for the month after `today`, or null when the asset does not pay in it.
 * Monthly payers: median of the last 3 months. Others: what they paid in the same month a year before.
 */
export function forecastNextMonth(events: ProventEvent[], today: Date) {
  const totals = new Map<string, number>();
  for (const event of events) totals.set(event.exDate.slice(0, 7), (totals.get(event.exDate.slice(0, 7)) ?? 0) + event.amountPerShare);

  const lastYear = monthKeyAt(today, -11);
  const sameMonth = events.filter((event) => event.exDate.startsWith(lastYear)).sort((left, right) => left.exDate.localeCompare(right.exDate));
  const recentMonths = Array.from({ length: 12 }, (_, index) => monthKeyAt(today, -index)).filter((month) => totals.has(month));

  if (recentMonths.length >= 10) {
    const [, median] = recentMonths.slice(0, 3).map((month) => totals.get(month)!).sort((left, right) => left - right);
    const latest = events.map((event) => event.exDate).sort().at(-1)!;
    return { amountPerShare: median, day: Number((sameMonth[0]?.exDate ?? latest).slice(8)), monthly: true };
  }

  if (sameMonth.length === 0) return null;
  return { amountPerShare: totals.get(lastYear)!, day: Number(sameMonth[0].exDate.slice(8)), monthly: false };
}

/** Forecast for next month: only assets expected to pay in it, times the current quantity. */
export async function estimateNextDividends(
  fetchProvents: FetchProvents = (ticker) => fetchYahooProvents(ticker, "2y"),
  today = new Date()
) {
  const [assets, operations] = await Promise.all([listAssets(), listOperations()]);
  const failed: string[] = [];

  const items = await Promise.all(
    assets.map(async (asset) => {
      const profile = getTickerProfile(asset);
      if (profile.market !== "b3" || !profile.supported) return null;
      const ticker = profile.internalTicker;
      const quantity = quantityBefore(
        operations.filter((operation) => normalizeTicker(operation.assetTicker ?? "") === ticker),
        "9999-12-31"
      );
      if (quantity <= 0) return null;

      try {
        const forecast = forecastNextMonth(await fetchProvents(ticker), today);
        if (!forecast) return null;
        return { ticker, quantity, ...forecast, total: Math.round(quantity * forecast.amountPerShare * 100) / 100 };
      } catch {
        failed.push(ticker);
        return null;
      }
    })
  );

  const found = items.filter((item) => item !== null).sort((left, right) => right.total - left.total);
  return {
    month: monthKeyAt(today, 1),
    items: found,
    total: Math.round(found.reduce((sum, item) => sum + item.total, 0) * 100) / 100,
    failed
  };
}
