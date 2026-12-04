import "server-only";
import {storedTripletexConnection,unprotectTripletexToken} from "./tripletexCredentials";
import {tripletexOpenSession,tripletexRead} from "./tripletexApi";
import {osloDateKey} from "./osloTime";

const pageSize=500;
const fields="id,invoiceNumber,invoiceDate,isCharged,isCreditNote,orders%28id%29";

export function confirmedTripletexDraftInvoices(invoices,orderIds){
 const matches=new Map();
 for(const invoice of invoices){
  if(invoice.isCharged!==true||invoice.isCreditNote!==false||
    !Number.isSafeInteger(invoice.invoiceNumber)||invoice.invoiceNumber<=0||
    !/^\d{4}-\d{2}-\d{2}$/.test(invoice.invoiceDate||"")||
    !Array.isArray(invoice.orders)||invoice.orders.length!==1)continue;
  const id=Number(invoice.orders[0]?.id);
  if(!orderIds.has(id))continue;
  const previous=matches.get(id);
  matches.set(id,previous===undefined?invoice:null);
 }
 return matches;
}

export async function syncTripletexDraftInvoiceStatus(s){
 const drafts=[];
 for(let offset=0;;offset+=pageSize){
  const {data,error}=await s.from("invoice_drafts")
   .select("id,tripletex_order_id,tripletex_order_started_at,customer")
   .not("tripletex_order_id","is",null).is("tripletex_invoice_number",null)
   .order("tripletex_order_started_at").order("id").range(offset,offset+pageSize-1);
  if(error||!Array.isArray(data))throw Error("Overførte kladder kunne ikke leses.");
  drafts.push(...data);
  if(data.length<pageSize)break;
 }
 if(!drafts.length)return {checked:0,updated:0};

 const connection=await storedTripletexConnection(s);
 if(connection?.environment!=="production")throw Error("Koble til Tripletex-produksjonskontoen først.");
 const session=await tripletexOpenSession(unprotectTripletexToken(connection),connection.environment);
 // Search from the oldest handoff. Tripletex's date range excludes the end date.
 const start=drafts.reduce((earliest,draft)=>{
  const workDate=draft.customer?.workDate;
  return /^\d{4}-\d{2}-\d{2}$/.test(workDate||"")&&workDate<earliest?workDate:earliest;
 },osloDateKey(new Date(drafts[0].tripletex_order_started_at)));
 const tomorrow=new Date();
 tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
 const end=osloDateKey(tomorrow);
 const invoices=[];
 for(let offset=0;;offset+=pageSize){
  const page=await tripletexRead("/invoice?invoiceDateFrom="+start+"&invoiceDateTo="+end+
   "&from="+offset+"&count="+pageSize+"&sorting=id&fields="+fields,
   session,connection.environment);
  if(!Array.isArray(page.values))throw Error("Tripletex returnerte ingen gyldig fakturaliste.");
  invoices.push(...page.values);
  if(page.values.length<pageSize)break;
 }
 const matches=confirmedTripletexDraftInvoices(invoices,new Set(drafts.map(row=>Number(row.tripletex_order_id))));
 let updated=0;
 for(const row of drafts){
  const match=matches.get(Number(row.tripletex_order_id));
  if(!match)continue;
  const saved=await s.from("invoice_drafts")
   .update({tripletex_invoice_number:match.invoiceNumber,tripletex_invoice_date:match.invoiceDate})
   .eq("id",row.id).eq("tripletex_order_id",row.tripletex_order_id)
   .is("tripletex_invoice_number",null).select("id").maybeSingle();
  if(saved.error)throw Error("Fakturastatus fra Tripletex kunne ikke lagres.");
  if(saved.data)updated++;
 }
 return {checked:drafts.length,updated};
}
