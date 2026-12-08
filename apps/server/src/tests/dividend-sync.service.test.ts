import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { runWithAuthContext } from "../auth/auth-context";
import { createAsset, createOperation, listDividends } from "../repositories/investment.repository";
import { estimateNextDividends, quantityBefore, syncDividends } from "../services/dividend-sync.service";

const operation = (type: string, date: string, quantity: number) => ({ type, date, quantity, price: 10, fees: 0, totalValue: quantity * 10 });

test("quantityBefore ignores operations on or after the ex-date", () => {
  const operations = [operation("COMPRA", "2026-01-10", 10), operation("VENDA", "2026-02-01", 4), operation("COMPRA", "2026-03-01", 100)];
  assert.equal(quantityBefore(operations, "2026-03-01"), 6);
  assert.equal(quantityBefore(operations, "2026-01-10"), 0);
});

test("syncDividends creates expected dividends once", async () => {
  await runWithAuthContext({ userId: randomUUID(), role: "user", channel: "web" }, async () => {
    await createAsset({ name: "Maxi Renda", ticker: "MXRF11", category: "FII", currency: "BRL", active: true });
    await createOperation({ ...operation("COMPRA", "2026-01-10", 100), assetTicker: "MXRF11" });
    const fetchProvents = async () => [
      { exDate: "2025-12-01", amountPerShare: 0.1 },
      { exDate: "2026-02-02", amountPerShare: 0.095 }
    ];

    assert.equal((await syncDividends(fetchProvents)).created, 1);
    assert.equal((await syncDividends(fetchProvents)).created, 0);
    const [dividend] = await listDividends();
    assert.equal(dividend.status, "expected");
    assert.equal(dividend.totalValue, 9.5);

    const estimate = await estimateNextDividends(fetchProvents);
    assert.equal(estimate.total, 9.5);
    assert.equal(estimate.items[0].exDate, "2026-02-02");
  });
});
