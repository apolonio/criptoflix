import { z } from "zod";
const amount = z.number().finite().nonnegative().max(1e12).multipleOf(0.01);
export const investment = z
  .object({
    id: z.string().uuid(),
    bank: z.string().trim().min(1).max(60),
    product: z.string().trim().min(1).max(50),
    name: z.string().trim().max(90),
    currency: z.enum(["BRL", "USD"]),
    principal: amount,
    balance: amount,
    date: z.string().date(),
    maturity: z.union([z.literal(""), z.string().date()]),
    rate: z.string().trim().max(48),
  })
  .strict();
export const book = z
  .object({
    fx: z.number().positive().max(10000).nullable(),
    items: z.array(investment).max(1000),
  })
  .strict()
  .refine((b) => new Set(b.items.map((i) => i.id)).size === b.items.length);

export const flow = z.object({
  id: z.string().uuid(),
  itemId: z.string().uuid(),
  label: z.string(),
  date: z.string().date(),
  kind: z.enum(["deposit", "withdraw"]),
  amount: amount.positive(),
  brl: amount.positive(),
  currency: z.enum(["BRL", "USD"]),
  prior: investment.nullable(),
  after: investment,
});
export const storedBook = z.object({
  items: z.array(investment),
  fx: z.number().positive().nullable(),
  flows: z.array(flow).default([]),
});
export const operation = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("initial"),
    id: z.string().uuid(),
    brl: amount.positive().optional(),
  }),
  z.object({ kind: z.literal("undo"), id: z.string().uuid() }),
  ...(["deposit", "withdraw"] as const).map((kind) =>
    z.object({
      kind: z.literal(kind),
      id: z.string().uuid(),
      date: z.string().date(),
      amount: amount.positive(),
      brl: amount.positive().optional(),
    }),
  ),
]);
const cents = (v: number) => Math.round(v * 100);
export function applyChange(
  old: z.infer<typeof storedBook>,
  input: unknown,
  op?: unknown,
) {
  const current = book.parse({ items: old.items, fx: old.fx });
  const next = op === undefined ? book.parse(input) : current;
  const flows = old.flows.slice();
  if (op === undefined) {
    for (const f of flows) {
      const i = next.items.find((i) => i.id === f.itemId);
      if (!i || i.currency !== f.currency) throw Error("Vínculo inválido");
    }
    return { ...next, flows };
  }
  const action = operation.parse(op);
  if (action.kind === "undo") {
    const last = flows.pop();
    if (
      !last ||
      last.id !== action.id ||
      JSON.stringify(current.items.find((i) => i.id === last.itemId)) !==
        JSON.stringify(last.after)
    )
      throw Error("Posição alterada");
    return {
      ...current,
      flows,
      items: current.items.flatMap((i) =>
        i.id !== last.itemId ? [i] : last.prior ? [last.prior] : [],
      ),
    };
  }
  const prior = current.items.find((i) => i.id === action.id);
  let after: z.infer<typeof investment>, value: number;
  if (action.kind === "initial") {
    if (prior) throw Error("Duplicado");
    after = investment.parse(input);
    if (after.id !== action.id) throw Error("Identificador inválido");
    value = after.principal;
    next.items.push(after);
  } else {
    if (!prior || action.date < prior.date)
      throw Error("Data anterior ao saldo");
    value = action.amount;
    const delta = cents(value),
      total = cents(prior.balance),
      base = cents(prior.principal);
    if (action.kind === "withdraw" && delta > total)
      throw Error("Saldo insuficiente");
    const buy = action.kind === "deposit";
    after = investment.parse({
      ...prior,
      date: action.date,
      balance: (total + (buy ? delta : -delta)) / 100,
      principal:
        (buy ? base + delta : Math.round(base * ((total - delta) / total))) /
        100,
    });
    next.items = next.items.map((i) => (i.id === after.id ? after : i));
  }
  if (
    after.date >
    new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
  )
    throw Error("Data futura");
  const item = flow.parse({
    id: crypto.randomUUID(),
    itemId: after.id,
    kind: action.kind === "withdraw" ? "withdraw" : "deposit",
    label: [after.bank, after.product, after.name].filter(Boolean).join(" · "),
    amount: value,
    currency: after.currency,
    brl: after.currency === "BRL" ? value : action.brl,
    date: after.date,
    prior: prior ?? null,
    after,
  });
  return { ...book.parse(next), flows: [...flows, item] };
}
