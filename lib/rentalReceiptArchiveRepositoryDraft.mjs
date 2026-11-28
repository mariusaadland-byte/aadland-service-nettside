// Inject a trusted server-side database client. No grants or activation here.
export function receiptArchiveRepositoryDraft(client){
 if(typeof client?.rpc!=="function")throw new TypeError("Database client required");
 return {async insertOrRead(record){
  const {data,error}=await client.rpc("draft_store_rental_receipt",{
   p_identity:record.identity,p_group:record.group_id,p_kind:record.kind,
   p_event:record.event_id,p_number:String(record.document_number),
   p_amount:String(record.amount_ore),p_reference:record.payment_reference,
   p_confirmed:record.confirmed_at,p_bytes:"\\x"+Buffer.from(record.document_bytes).toString("hex"),
   p_digest:record.document_digest
  });
  if(error)throw new Error("Receipt archive RPC failed");
  if(!Array.isArray(data)||data.length!==1)return null;
  const {inserted,receipt}=data[0];
  if(typeof inserted!=="boolean"||!receipt||typeof receipt.document_bytes!=="string"||!/^\\x(?:[0-9a-f]{2})+$/i.test(receipt.document_bytes)||receipt.document_bytes.length>2097154)return null;
  return {inserted,row:{...receipt,document_bytes:Buffer.from(receipt.document_bytes.slice(2),"hex")}};
 }};
}
