import {classifyReceiptArchiveReplay} from "./rentalReceiptArchiveReplay.mjs";
import {verifyReceiptArchiveDocument} from "./rentalReceiptArchiveIntegrity.mjs";
// Repository contract: insertOrRead must atomically insert without updating
// on conflict, then return the committed winning row with decoded PDF bytes.
// Only trusted server-side evidence may reach this adapter.
export async function storeReceiptArchiveDraft({repository,record}={}){
 if(!record||typeof repository?.insertOrRead!=="function"||
 !verifyReceiptArchiveDocument({documentNumber:record.document_number,bytes:record.document_bytes,digest:record.document_digest}))return {status:"review"};
 const result=await repository.insertOrRead(record);
 if(!result||classifyReceiptArchiveReplay(record,result.row)!=="existing")return {status:"review"};
 if(result.inserted!==true&&result.inserted!==false)return {status:"review"};
 if(result.inserted&&result.row.document_digest!==record.document_digest)return {status:"review"};
 return {status:result.inserted?"created":"existing",identity:record.identity,documentNumber:String(result.row.document_number)};
}
