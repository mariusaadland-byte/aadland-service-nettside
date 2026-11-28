import test from "node:test";
import assert from "node:assert/strict";
import {receiptArchiveRepositoryDraft} from "../lib/rentalReceiptArchiveRepositoryDraft.mjs";
const key={identity:"a".repeat(64),group_id:"123e4567-e89b-42d3-a456-426614174000",kind:"deposit",event_id:"deposit-1"};
test("reservation preserves exact document number",async()=>{
 const repo=receiptArchiveRepositoryDraft({rpc:async(name,args)=>{
 assert.equal(name,"draft_reserve_rental_receipt_number");
 assert.equal(args.p_identity,key.identity);
 return {data:"9007199254740993",error:null};
 }});
 assert.deepEqual(await repo.reserve(key),{...key,document_number:"9007199254740993"});
});
test("reservation rejects unsafe numeric response",async()=>{
 const repo=receiptArchiveRepositoryDraft({rpc:async()=>({data:9007199254740992})});
 assert.equal(await repo.reserve(key),null);
});
test("archive RPC encodes and decodes PDF bytes",async()=>{
 const bytes=Buffer.from("%PDF-1.7\nexample\n%%EOF");
 const record={...key,document_number:"1",amount_ore:50000,payment_reference:"deposit-1",confirmed_at:"2026-11-28T10:00:00Z",document_bytes:bytes,document_digest:"b".repeat(64)};
 const repo=receiptArchiveRepositoryDraft({rpc:async(name,args)=>{
 assert.equal(name,"draft_store_rental_receipt");
 assert.equal(args.p_bytes,"\\x"+bytes.toString("hex"));
 return {data:[{inserted:true,receipt:{...record,document_bytes:args.p_bytes}}]};
 }});
 assert.deepEqual(await repo.insertOrRead(record),{inserted:true,row:record});
});
test("database errors are not treated as successful writes",async()=>{
 const repo=receiptArchiveRepositoryDraft({rpc:async()=>({error:{message:"failure"}})});
 await assert.rejects(repo.reserve(key),/reservation failed/);
});
