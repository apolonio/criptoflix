// Quantities are fixed-point integer units; never use floating point for balances.
export const SCALE = 10n ** 18n;
export function units(value: string): bigint {
  if (!/^\d{1,20}(\.\d{1,18})?$/.test(value)) throw new Error("Quantidade inválida");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(18, "0"));
}
export function decimal(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const abs = value < 0n ? -value : value;
  const fraction = (abs % SCALE).toString().padStart(18, "0").replace(/0+$/, "");
  return sign + (abs / SCALE).toString() + (fraction ? "." + fraction : "");
}
export type Movement = {
  asset: string; quantity: string; type: "buy" | "sell" | "transfer";
  from?: string; to?: string; fee?: string;
};
// Fee is denominated in the same asset; other fee assets require a separate entry.
export function balances(entries: Movement[]) {
  const result = new Map<string, bigint>();
  function add(asset: string, wallet: string, delta: bigint) {
    const key = JSON.stringify([asset, wallet]);
    const next = (result.get(key) ?? 0n) + delta;
    if (next < 0n) throw new Error("Saldo insuficiente");
    result.set(key, next);
  }
  for (const entry of entries) {
    const qty = units(entry.quantity), fee = units(entry.fee ?? "0");
    if (!entry.asset || qty <= 0n) throw new Error("Movimentação inválida");
    if (entry.type === "buy" && entry.to && !entry.from && fee <= qty) {
      add(entry.asset, entry.to, qty - fee);
    } else if (entry.type === "sell" && entry.from && !entry.to) {
      add(entry.asset, entry.from, -(qty + fee));
    } else if (entry.type === "transfer" && entry.from && entry.to && entry.from !== entry.to) {
      add(entry.asset, entry.from, -(qty + fee));
      add(entry.asset, entry.to, qty);
    } else throw new Error("Origem ou destino inválido");
  }
  return result;
}
