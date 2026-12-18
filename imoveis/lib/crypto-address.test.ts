import { test } from "node:test";
import assert from "node:assert/strict";
import { walletInput } from "./crypto-address";
test("accept Ethereum public address format",()=>{
  assert.equal(walletInput.safeParse({wallet:"MetaMask",network:"Ethereum",address:"0x"+"1".repeat(40)}).success,true);
});
test("reject private key and recovery words",()=>{
  for(const address of ["0x"+"1".repeat(64),"word ".repeat(12),"xpub"+"a".repeat(107)]) {
    assert.equal(walletInput.safeParse({wallet:"MetaMask",network:"Ethereum",address}).success,false);
  }
});
test("reject unexpected secret field",()=>{
  assert.equal(walletInput.safeParse({wallet:"MetaMask",network:"Ethereum",address:"0x"+"1".repeat(40),seed:"not a real seed"}).success,false);
});
