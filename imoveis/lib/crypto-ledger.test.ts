import { test } from "node:test";
import assert from "node:assert/strict";
import { balances, units, decimal } from "./crypto-ledger";

test("transfer preserves total except fee", () => {
  const result = balances([
    {asset:"BTC",type:"buy",quantity:"0.1",to:"exchange"},
    {asset:"BTC",type:"transfer",quantity:"0.09",fee:"0.0001",from:"exchange",to:"wallet"}
  ]);
  assert.equal(decimal([...result.values()].reduce((a,b)=>a+b,0n)),"0.0999");
});
test("reject overspending", () => {
  assert.throws(()=>balances([{asset:"BTC",type:"sell",quantity:"1",from:"wallet"}]));
});
test("exact smallest unit", () => {
  assert.equal(decimal(units("0.000000000000000001")),"0.000000000000000001");
});
