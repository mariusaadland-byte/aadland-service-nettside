import {verifyReceiptArchiveDocument} from "./rentalReceiptArchiveIntegrity.mjs";
// Pure replay check. Persistence must use an atomic insert-on-conflict and
// read the winning row from the trusted database, never overwrite it.
export function classifyReceiptArchiveReplay(expected,existing){
 if(!expected||!existing)return "review";
 const keys=["identity","group_id","kind","event_id","currency","payment_reference"];
 if(keys.some(k=>typeof expected[k]!=="string"||expected[k]!==existing[k]))return "review";
 for(const k of ["document_number","amount_ore"]){
  if(!/^[1-9][0-9]*$/.test(String(expected[k]))||String(expected[k])!==String(existing[k]))return "review";
 }
 const t=Date.parse(expected.confirmed_at);
 if(!Number.isFinite(t)||t!==Date.parse(existing.confirmed_at))return "review";
 if(!verifyReceiptArchiveDocument({documentNumber:existing.document_number,bytes:existing.document_bytes,digest:existing.document_digest}))return "review";
 return "existing";
}
