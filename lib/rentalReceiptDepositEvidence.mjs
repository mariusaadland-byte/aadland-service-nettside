import {rentalReceiptDraft} from "./rentalReceiptDraft.mjs";
// Draft adapter contract: server must construct evidence from verified persisted
// deposit and refund records. Never accept these fields from customer requests.
const digest=s=>typeof s==="string"&&/^[a-f0-9]{64}$/i.test(s);
export function depositReceiptEvidence({group,deposit,refund,previousRefundOre}={}){
 if(!group||!deposit||deposit.groupId!==group.id||deposit.status!=="confirmed"||deposit.currency!=="NOK"||deposit.amountOre!==group.deposit_ore||!digest(deposit.proofDigest))return null;
 const source=refund??deposit;
 if(source.groupId!==group.id||source.status!=="confirmed"||source.currency!=="NOK"||!digest(source.proofDigest))return null;
 if(refund&&(refund.depositEventId!==deposit.eventId||!Number.isSafeInteger(previousRefundOre)||previousRefundOre<0||!(Date.parse(refund.confirmedAt)>=Date.parse(deposit.confirmedAt))))return null;
 const event={groupId:group.id,kind:refund?"deposit_refund":"deposit",currency:"NOK",status:"confirmed",amountOre:source.amountOre,reference:source.reference,eventId:source.eventId,confirmedAt:source.confirmedAt,originalDepositOre:deposit.amountOre,previousRefundOre:refund?previousRefundOre:0};
 const receipt=rentalReceiptDraft({group,event});
 return receipt?{event,receipt}:null;
}
