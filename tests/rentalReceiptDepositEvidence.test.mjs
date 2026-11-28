import test from "node:test";
import assert from "node:assert/strict";
import {depositReceiptEvidence} from "../lib/rentalReceiptDepositEvidence.mjs";
const group={id:"123e4567-e89b-42d3-a456-426614174000",deposit_ore:50000};
const deposit={groupId:group.id,status:"confirmed",currency:"NOK",amountOre:50000,proofDigest:"a".repeat(64),eventId:"deposit-1",reference:"deposit-1",confirmedAt:"2026-11-28T10:00:00Z"};
const refund={...deposit,depositEventId:deposit.eventId,eventId:"refund-1",reference:"refund-1",amountOre:20000,confirmedAt:"2026-11-28T12:00:00Z"};
test("confirmed deposit produces stable liability receipt",()=>{
 const a=depositReceiptEvidence({group,deposit});
 assert.equal(a?.receipt.kind,"deposit");
 assert.equal(a.receipt.accountingClass,"deposit_liability");
 assert.equal(a.receipt.identity,depositReceiptEvidence({group,deposit}).receipt.identity);
});
test("partial and full refunds",()=>{
 assert.equal(depositReceiptEvidence({group,deposit,refund,previousRefundOre:0})?.receipt.amountOre,20000);
 assert.equal(depositReceiptEvidence({group,deposit,refund:{...refund,amountOre:50000},previousRefundOre:0})?.receipt.amountOre,50000);
});
test("reject excessive cumulative refund and missing history",()=>{
 assert.equal(depositReceiptEvidence({group,deposit,refund,previousRefundOre:40000}),null);
 assert.equal(depositReceiptEvidence({group,deposit,refund}),null);
});
test("reject unconfirmed or unrelated evidence",()=>{
 for(const bad of [{status:"pending"},{proofDigest:""},{groupId:"other"},{currency:"USD"},{amountOre:1}])
  assert.equal(depositReceiptEvidence({group,deposit:{...deposit,...bad}}),null);
 assert.equal(depositReceiptEvidence({group,deposit,refund:{...refund,depositEventId:"other"},previousRefundOre:0}),null);
});
