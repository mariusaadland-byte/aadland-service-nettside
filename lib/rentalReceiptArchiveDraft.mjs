import {rentalReceiptDraft} from "./rentalReceiptDraft.mjs";
import {buildRentalReceiptPdfDraft} from "./rentalReceiptPdfDraft.mjs";
import {receiptArchiveDocument} from "./rentalReceiptArchiveIntegrity.mjs";
// Pure composition only. Reservation and event must be loaded from trusted
// server records. Caller must persist atomically and verify existing replays.
export function buildReceiptArchiveDraft({group,event,issuer,customer,reservation}={}){
 const receipt=rentalReceiptDraft({group,event});
 if(!receipt||!reservation||reservation.identity!==receipt.identity||reservation.group_id!==receipt.groupId||reservation.kind!==receipt.kind||reservation.event_id!==event.eventId)return null;
 const number=String(reservation.document_number??"");
 if(!/^[1-9][0-9]{0,18}$/.test(number)||BigInt(number)>9223372036854775807n)return null;
 const pdf=buildRentalReceiptPdfDraft({group,event,issuer,customer,documentNumber:number});
 const doc=receiptArchiveDocument({documentNumber:number,bytes:pdf});
 if(!doc)return null;
 return {identity:receipt.identity,group_id:receipt.groupId,kind:receipt.kind,event_id:event.eventId,document_number:doc.documentNumber,amount_ore:receipt.amountOre,currency:receipt.currency,payment_reference:receipt.reference,confirmed_at:receipt.confirmedAt,document_bytes:doc.bytes,document_digest:doc.digest};
}
