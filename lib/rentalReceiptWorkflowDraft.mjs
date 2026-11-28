import {capturedRentalReceiptEvidence} from "./rentalReceiptPaymentEvidence.mjs";
import {depositReceiptEvidence} from "./rentalReceiptDepositEvidence.mjs";
import {buildReceiptArchiveDraft} from "./rentalReceiptArchiveDraft.mjs";
import {storeReceiptArchiveDraft} from "./rentalReceiptArchiveStoreDraft.mjs";
// Internal draft only: evidence and method must be loaded from trusted server records.
// No route, email dispatch, database grants or production activation.
export async function rentalReceiptWorkflowDraft({kind,group,claim,payment,deposit,refund,previousRefundOre,method,issuer,customer,repository}={}){
 if(!["payment","deposit","deposit_refund"].includes(kind)||typeof repository?.reserve!=="function"||typeof repository?.insertOrRead!=="function")return {status:"review"};
 if(kind==="deposit"&&refund||kind==="deposit_refund"&&!refund)return {status:"review"};
 const evidence=kind==="payment"?capturedRentalReceiptEvidence({group,claim,payment}):depositReceiptEvidence({group,deposit,refund,previousRefundOre});
 if(!evidence||evidence.receipt.kind!==kind)return {status:"review"};
 const event={...evidence.event,method:kind==="payment"?"Vipps":method};
 if(typeof event.method!=="string"||!event.method.trim()||event.method.length>40||/[\x00-\x1f\x7f]/.test(event.method))return {status:"review"};
 const reservation=await repository.reserve({identity:evidence.receipt.identity,group_id:group.id,kind,event_id:event.eventId});
 const record=buildReceiptArchiveDraft({group,event,issuer,customer,reservation});
 if(!record)return {status:"review"};
 return storeReceiptArchiveDraft({repository,record});
}
