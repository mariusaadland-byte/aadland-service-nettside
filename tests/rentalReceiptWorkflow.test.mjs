import test from "node:test";
import assert from "node:assert/strict";
import {rentalReceiptWorkflowDraft} from "../lib/rentalReceiptWorkflowDraft.mjs";
const group={id:"123e4567-e89b-42d3-a456-426614174000",deposit_ore:50000,order_number:"AU-1"};
const deposit={groupId:group.id,status:"confirmed",currency:"NOK",amountOre:50000,proofDigest:"a".repeat(64),eventId:"deposit-1",reference:"deposit-1",confirmedAt:"2026-11-28T10:00:00Z"};
const input={kind:"deposit",group,deposit,method:"Bank",issuer:{name:"Aadland Utleie",orgNumber:"123456789"},customer:{name:"Testkunde"}};
test("deposit creates one archived PDF and reuses it on replay",async()=>{
 let row;
 const repository={reserve:async key=>({...key,document_number:"1"}),insertOrRead:async record=>{
 if(row)return {inserted:false,row};
 row=record;return {inserted:true,row};
 }};
 assert.equal((await rentalReceiptWorkflowDraft({...input,repository})).status,"created");
 assert.equal(row.document_bytes.subarray(0,5).toString(),"%PDF-");
 assert.equal((await rentalReceiptWorkflowDraft({...input,repository})).status,"existing");
});
test("unconfirmed evidence never reaches repository",async()=>{
 const repository={reserve:async()=>assert.fail("unexpected reservation"),insertOrRead:async()=>assert.fail("unexpected write")};
 assert.deepEqual(await rentalReceiptWorkflowDraft({...input,deposit:{...deposit,status:"pending"},repository}),{status:"review"});
});
