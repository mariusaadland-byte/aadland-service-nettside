// Server-side draft. Authorization and database pagination must precede projection.
const kinds=["payment","deposit","deposit_refund"];
export function receiptAdminListDraft(rows,{kind,query}={}){
 if(!Array.isArray(rows)||kind&&!kinds.includes(kind))return [];
 const q=typeof query==="string"?query.trim().toLowerCase().slice(0,120):"";
 return rows.filter(r=>r&&kinds.includes(r.kind)&&(!kind||r.kind===kind)&&typeof r.identity==="string"&&/^[a-f0-9]{64}$/.test(r.identity)).map(r=>({
 identity:r.identity,documentNumber:String(r.document_number),orderNumber:String(r.order_number??""),customerName:String(r.customer_name??""),kind:r.kind,amountOre:r.amount_ore,currency:r.currency,confirmedAt:r.confirmed_at,deliveryState:r.delivery_state??"unknown"
 })).filter(r=>!q||[r.documentNumber,r.orderNumber,r.customerName].some(v=>v.toLowerCase().includes(q)));
}
