import test from "node:test";
import assert from "node:assert/strict";
import {receiptArchiveDocument,verifyReceiptArchiveDocument} from "../lib/rentalReceiptArchiveIntegrity.mjs";
const bytes=Buffer.from("%PDF-1.7\nexample\n%%EOF");
test("archive digest detects changed bytes",()=>{
 const doc=receiptArchiveDocument({documentNumber:"1",bytes});
 assert.ok(doc);
 assert.equal(verifyReceiptArchiveDocument(doc),true);
 assert.equal(verifyReceiptArchiveDocument({...doc,bytes:Buffer.from("%PDF-1.7\nchanged\n%%EOF")}),false);
});
test("invalid numbers and files are rejected",()=>{
 for(const documentNumber of [0,-1,1.5,"01","9223372036854775808",Number.MAX_SAFE_INTEGER+1])
 assert.equal(receiptArchiveDocument({documentNumber,bytes}),null);
 for(const bad of [Buffer.from("not a pdf"),Buffer.alloc(1048577),null])
 assert.equal(receiptArchiveDocument({documentNumber:1,bytes:bad}),null);
 assert.equal(receiptArchiveDocument({documentNumber:"9223372036854775807",bytes}).documentNumber,"9223372036854775807");
});
