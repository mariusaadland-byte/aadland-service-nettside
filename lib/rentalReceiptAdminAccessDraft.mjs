import {receiptAdminListDraft} from "./rentalReceiptAdminListDraft.mjs";
import {verifyReceiptArchiveDocument} from "./rentalReceiptArchiveIntegrity.mjs";
// Internal draft: authorize must verify the current server session and rental
// admin permission. Never supply an authorization result from browser input.
export function receiptAdminAccessDraft({authorize,repository}={}){
 async function allowed(){return typeof authorize==="function"&&(await authorize())===true;}
 return {
 async list(filters={}){
  if(!await allowed())return {status:403};
  const rows=await repository.listMetadata({limit:100});
  return {status:200,rows:receiptAdminListDraft(rows,filters)};
 },
 async download(identity){
  if(!await allowed())return {status:403};
  if(typeof identity!=="string"||!/^[a-f0-9]{64}$/.test(identity))return {status:400};
  const row=await repository.findDocument(identity);
  if(!row||row.identity!==identity)return {status:404};
  if(!verifyReceiptArchiveDocument({documentNumber:row.document_number,bytes:row.document_bytes,digest:row.document_digest}))return {status:409};
  return {status:200,bytes:Buffer.from(row.document_bytes),headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=kvittering-"+String(row.document_number)+".pdf","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}};
 }
 };
}
