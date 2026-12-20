import { z } from "zod";
import { walletNames } from "./crypto-address";
import { balances, units, decimal } from "./crypto-ledger";
export const coins = [
  ["BTC", "Bitcoin", "bitcoin", "#f49419", "₿"],
  ["ETH", "Ethereum", "ethereum", "#6079dc", "♦"],
  ["SOL", "Solana", "solana", "#7047bd", "≋"],
  ["ADA", "Cardano", "cardano", "#1765b9", "✺"],
  ["STX", "Stacks", "blockstack", "#5146ad", "≠"],
  ["USDT", "Tether", "tether", "#159878", "₮"],
];
const amount = z.string().regex(/^\d{1,15}(\.\d{1,18})?$/);
export const entry = z
  .object({
    date: z.string().date(),
    cashImpact: z.boolean().optional(),
    estimated: z.boolean().optional(),
    exchange: z.enum(walletNames).optional(),
    referenceUSD: amount.optional(),
    exchangeRate: amount.optional(),
    type: z.enum(["buy", "sell", "transfer"]),
    asset: z.string().refine((x) => coins.some((c) => c[0] === x)),
    quantity: amount,
    fee: amount,
    from: z.enum(walletNames).optional(),
    to: z.enum(walletNames).optional(),
    total: z.string().regex(/^\d{1,13}(\.\d{1,2})?$/),
  })
  .strict();
export type Row = z.infer<typeof entry>;
export function portfolio(rows: Row[]) {
  const sorted = rows.slice().sort((a, b) => a.date.localeCompare(b.date));
  const wallets = balances(sorted);
  const positions = coins.map(([symbol, name, id, color, icon]) => {
    let qty = 0n,
      cost = 0n,
      spent = 0,
      received = 0;
    for (const r of sorted.filter((r) => r.asset === symbol)) {
      const q = units(r.quantity),
        fee = units(r.fee),
        value = units(r.total);
      if (r.type === "buy") {
        if (q <= fee || !value)
          throw Error("Confira a taxa e o valor da compra.");
        qty += q - fee;
        cost += value;
        spent += Number(r.total);
      } else {
        const out = fee + (r.type === "sell" ? q : 0n);
        if (r.type === "sell" && !value)
          throw Error("Informe o valor da venda.");
        if (qty) cost -= (cost * out) / qty;
        qty -= out;
        if (r.type === "sell") received += Number(r.total);
      }
    }
    return {
      symbol,
      name,
      id,
      color,
      icon,
      qty: decimal(qty),
      cost: Number(decimal(cost)),
      spent,
      received,
    };
  });
  return { positions, wallets };
}

// Format the fixed-point string without rounding through a floating-point number.
export function formatQuantity(qty: string, symbol: string) {
  const [whole, fraction = ""] = qty.split(".");
  const digits = fraction.padEnd(symbol === "BTC" ? 8 : 0, "0");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (digits ? "," + digits : "");
}
