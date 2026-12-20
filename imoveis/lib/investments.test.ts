import { test } from "node:test";
import assert from "node:assert/strict";
import { book } from "./investments";
const item = {
  id: crypto.randomUUID(),
  bank: "Mercado Pago",
  product: "Cofrinho",
  name: "Reserva",
  principal: 1000,
  balance: 1012.34,
  currency: "BRL",
  date: "2026-12-18",
  maturity: "",
  rate: "",
};
test("Cadastro em reais e dólares sem duplicar identificadores", () => {
  assert.ok(
    book.safeParse({
      fx: 5.3,
      items: [
        item,
        { ...item, id: crypto.randomUUID(), currency: "USD", bank: "Nomad" },
      ],
    }).success,
  );
  assert.ok(!book.safeParse({ fx: null, items: [item, item] }).success);
});
test("Rejeita saldos inválidos, campos desconhecidos e câmbio zero", () => {
  for (const change of [
    { balance: -1 },
    { balance: 1.001 },
    { currency: "XXX" },
    { extra: true },
    { date: "2026-02-31" },
  ])
    assert.ok(
      !book.safeParse({ fx: null, items: [{ ...item, ...change }] }).success,
    );
  assert.ok(!book.safeParse({ fx: 0, items: [] }).success);
});
import { applyChange, storedBook } from "./investments";
const empty = storedBook.parse({ items: [], fx: null });
const first = { ...item, date: "2025-12-10", balance: 1100 };
const initial = applyChange(empty, first, { kind: "initial", id: first.id });
const add = { kind: "deposit", id: item.id, date: "2026-01-01", amount: 100 };
test("Histórico anterior e atualização de extrato não geram aportes", () => {
  const legacy = applyChange(empty, { items: [first], fx: null });
  assert.equal(legacy.flows.length, 0);
  const edited = applyChange(initial, {
    items: [{ ...first, balance: 1200 }],
    fx: 5,
  });
  assert.equal(edited.flows.length, 1);
  assert.equal(edited.flows[0].brl, 1000);
  assert.throws(() =>
    applyChange(edited, null, { kind: "undo", id: edited.flows[0].id }),
  );
});
test("Aporte, resgate proporcional e estorno", () => {
  const a = applyChange(initial, null, add);
  assert.equal(a.items[0].balance, 1200);
  const r = applyChange(a, null, { ...add, kind: "withdraw", amount: 600 });
  assert.equal(r.items[0].principal, 550);
  assert.equal(r.items[0].balance, 600);
  assert.deepEqual(
    applyChange(r, null, { kind: "undo", id: r.flows[2].id }),
    a,
  );
  assert.throws(() =>
    applyChange(r, null, { ...add, kind: "withdraw", amount: 601 }),
  );
  assert.throws(() =>
    applyChange(initial, first, { kind: "initial", id: first.id }),
  );
});
test("Câmbio histórico de aportes permanece fixo", () => {
  const usd = applyChange(
    empty,
    { ...first, currency: "USD" },
    { kind: "initial", id: first.id, brl: 5120 },
  );
  assert.equal(
    applyChange(usd, { items: usd.items, fx: 6 }).flows[0].brl,
    5120,
  );
  assert.throws(() => applyChange(usd, null, add));
});

test("Um aporte de 10 mil e resgate de 5 mil deixam 5 mil de saldo e principal",()=>{
 const zero={...first,principal:0,balance:0};
 const start=storedBook.parse({items:[zero],fx:null});
 const a=applyChange(start,null,{...add,amount:10000});
 const b=applyChange(a,null,{...add,kind:"withdraw",amount:5000});
 assert.equal(b.items[0].principal,5000);
 assert.equal(b.items[0].balance,5000);
 assert.equal(b.flows.length,2);
 assert.deepEqual(applyChange(b,null,{kind:"undo",id:b.flows[1].id}),a);
});
