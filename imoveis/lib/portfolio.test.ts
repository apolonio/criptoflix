import { test } from "node:test";
import assert from "node:assert/strict";
import { portfolio, entry } from "./portfolio";
const buy = entry.parse({
  asset: "BTC",
  type: "buy",
  quantity: "0.1",
  fee: "0",
  total: "1000",
  date: "2026-01-01",
  to: "BlueWallet",
});
test("Custo médio e venda parcial", () => {
  const {
    positions: [p],
  } = portfolio([
    buy,
    { ...buy, total: "2000" },
    { ...buy, type: "sell", to: undefined, from: "BlueWallet" },
  ]);
  assert.equal(p.qty, "0.1");
  assert.equal(p.cost, 1500);
  assert.equal(p.received, 1000);
});
test("Transferência com taxa", () => {
  const {
    positions: [p],
  } = portfolio([
    buy,
    {
      ...buy,
      type: "transfer",
      from: "BlueWallet",
      to: "Xverse",
      total: "0",
      quantity: "0.09",
      fee: "0.001",
    },
  ]);
  assert.equal(p.qty, "0.099");
  assert.equal(p.cost, 990);
});
test("Bloqueia compra líquida zero", () =>
  assert.throws(() => portfolio([{ ...buy, fee: "0.1" }])));

import { formatQuantity } from "./portfolio";
test("Consolida corretora e carteiras sem contar transferências duas vezes", () => {
  const { positions } = portfolio([
    buy, { ...buy, to: "Binance", quantity: "0.02" },
    { ...buy, type: "transfer", from: "Binance", to: "Xverse", quantity: "0.01", total: "0" },
    { ...buy, type: "sell", from: "Xverse", to: undefined, quantity: "0.002", fee: "0.000001" },
    { ...buy, asset: "ADA", to: "Lace", quantity: "1500" }
  ]);
  assert.equal(positions.find(p => p.symbol === "BTC")?.qty, "0.117999");
  assert.equal(positions.find(p => p.symbol === "ADA")?.qty, "1500");
});
test("Exibe quantidades em português sem perder casas decimais", () => {
  assert.equal(formatQuantity("0.159843", "BTC"), "0,15984300");
  assert.equal(formatQuantity("6.86", "SOL"), "6,86");
  assert.equal(formatQuantity("3250", "ADA"), "3.250");
  assert.equal(formatQuantity("0.000000000000000001", "ETH"), "0,000000000000000001");
});
