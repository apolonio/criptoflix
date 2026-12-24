// Monetary values are integer BRL cents. No interest or penalties are implicit.
export type Installment = { number: number; dueDate: string; amountCents: number };
function cents(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Valor monetário inválido.");
  return value;
}
export function buildInstallments(priceCents: number, downCents: number, monthlyCents: number, firstDue: string): Installment[] {
  cents(priceCents); cents(downCents); cents(monthlyCents);
  if (!priceCents || downCents > priceCents) throw new Error("Valor da venda ou entrada inválido.");
  const balance = priceCents - downCents;
  if (!balance) return [];
  if (!monthlyCents || Math.ceil(balance / monthlyCents) > 1200) throw new Error("Quantidade de prestações inválida.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDue)) throw new Error("Vencimento inválido.");
  const date = new Date(firstDue + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== firstDue) throw new Error("Vencimento inválido.");
  const day = date.getUTCDate();
  const result: Installment[] = [];
  let remaining = balance;
  for (let i = 0; remaining > 0; i++) {
    const month = new Date(date.getTime());
    month.setUTCDate(1);
    month.setUTCMonth(date.getUTCMonth() + i);
    const end = new Date(month.getTime());
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    month.setUTCDate(Math.min(day, end.getUTCDate()));
    const amountCents = Math.min(remaining, monthlyCents);
    result.push({ number: i + 1, dueDate: month.toISOString().slice(0,10), amountCents });
    remaining -= amountCents;
  }
  return result;
}
export function saleBalance(priceCents: number, receivedCents: number[]) {
  cents(priceCents);
  const paid = receivedCents.reduce((sum, amount) => cents(sum + cents(amount)), 0);
  if (paid > priceCents) throw new Error("Recebimentos excedem o valor contratado.");
  return { paidCents: paid, outstandingCents: priceCents - paid };
}
