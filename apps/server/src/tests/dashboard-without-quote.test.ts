import assert from "node:assert/strict";
import test from "node:test";
import { runWithAuthContext } from "../auth/auth-context";
import { createAsset, createOperation } from "../repositories/investment.repository";
import { getDashboard } from "../services/portfolio.service";

test("position without quote counts at cost, not as a loss", async () => {
  const { metrics } = await runWithAuthContext({ userId: "no-quote-user", role: "user", email: "a@b.test", channel: "system" }, async () => {
    const asset = await createAsset({ name: "Sem cotacao", ticker: "ZZZZ3", category: "ACAO", currency: "BRL", active: true });
    await createOperation({ assetId: asset.id, assetTicker: "ZZZZ3", type: "COMPRA", quantity: 10, price: 5, fees: 0, totalValue: 50, date: "2026-01-02" });
    return getDashboard();
  });
  assert.equal(metrics.totalWealth, 50);
  assert.equal(metrics.totalProfit, 0);
});
