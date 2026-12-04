import {NextResponse} from "next/server";
import {getAdminUser} from "../../../../../../lib/auth";
import {db} from "../../../../../../lib/supabase";
import {sameOriginGuard} from "../../../../../../lib/requestGuard";
import {storedTripletexConnection,unprotectTripletexToken} from "../../../../../../lib/tripletexCredentials";
import {TripletexApiError,tripletexOpenSession,tripletexRead,tripletexCreateDraftOrder} from "../../../../../../lib/tripletexApi";
import {prepareTripletexDraftOrder} from "../../../../../../lib/tripletexInvoiceMapping";
import {osloDateKey} from "../../../../../../lib/osloTime";

import {getSource,getLink,transferTripletexCustomer} from "../../../../../../lib/tripletexCustomerTransfer";

export const maxDuration=90;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const fail=(error,status=409)=>reply({error},status);

export async function POST(req){
 const guard=sameOriginGuard(req);if(guard)return guard;
 const user=await getAdminUser();
 if(user?.role!=="owner"||process.env.VERCEL_ENV!=="production")
  return fail("Tripletex-overføring er tilgjengelig for eier i produksjon.",403);
 const input=await req.json().catch(()=>null);
 if(typeof input?.id!=="string"||!uuid.test(input.id)||typeof input.updatedAt!=="string")
  return fail("Velg og lagre en fakturakladd først.",400);
 const s=db();
 if(!s)return fail("Databasen er utilgjengelig.",503);

 let startedAt;
 try{
  const {data:invoice,error}=await s.from("invoice_drafts")
   .select("id,status,invoice_number,updated_at,customer,line_items,title,notes,due_date,due_date_mode,split_group_id,automatic_send,auto_send_state,planned_send_on,tripletex_order_started_at,tripletex_order_id,tripletex_order_number")
   .eq("id",input.id).maybeSingle();
  if(error)throw error;
  if(!invoice||invoice.status!=="draft"||invoice.invoice_number||
   invoice.split_group_id||invoice.automatic_send||invoice.auto_send_state||invoice.planned_send_on)
   return fail("Velg en kladd uten fakturanummer, deling eller planlagt utsending.");
  if(invoice.tripletex_order_id)
   return reply({orderId:invoice.tripletex_order_id,orderNumber:invoice.tripletex_order_number});
  const checking=Boolean(invoice.tripletex_order_started_at);
  if(!checking&&invoice.updated_at!==input.updatedAt)return fail("Last inn siste versjon av kladden før overføring.");
  if(["cash","vipps"].includes(invoice.customer?.paymentMethod))
   return fail("Velg vanlig faktura som betalingsmåte og lagre før EHF-overføring.");
  if(!uuid.test(invoice.customer?.contactId||""))
   return fail("Velg et lagret kundekort før du overfører kladden.");

  const connection=await storedTripletexConnection(s);
  if(connection?.environment!=="production")
   return fail("Koble til Tripletex-produksjonskontoen først.");
  const customer=await getSource(s,"contact",invoice.customer.contactId);
  if(!customer)return fail("Kundekortet finnes ikke lenger. Velg kunden på nytt.");
  const link=await getLink(s,customer,connection.environment);
  const session=await tripletexOpenSession(unprotectTripletexToken(connection),connection.environment);
  if(checking){
   if(link?.status!=="linked")return fail("Kundekoblingen må kontrolleres før ordren kan finnes i Tripletex.");
   const firstDay=osloDateKey(new Date(invoice.tripletex_order_started_at));
   const nextDay=new Date(firstDay+"T12:00:00Z");
   nextDay.setUTCDate(nextDay.getUTCDate()+1);
   const end=nextDay.toISOString().slice(0,10);
   const orders=await tripletexRead(
    "/order?customerId="+Number(link.tripletex_customer_id)+"&orderDateFrom="+firstDay+
    "&orderDateTo="+end+"&count=500&fields=id,number,reference",session,connection.environment);
   const matches=(Array.isArray(orders.values)?orders.values:[])
    .filter(order=>order.reference==="Aadland "+input.id&&Number.isSafeInteger(order.id)&&order.id>0);
   if(matches.length!==1||orders.values.length>=500)
    return fail("Fant ingen entydig ordre. Kontroller referanse Aadland "+input.id+" i Tripletex.");
   const [order]=matches;
   const recovered=await s.from("invoice_drafts")
    .update({tripletex_order_id:order.id,tripletex_order_number:String(order.number??"")||null})
    .eq("id",input.id).eq("tripletex_order_started_at",invoice.tripletex_order_started_at)
    .select("tripletex_order_id").maybeSingle();
   if(recovered.error||!recovered.data)throw Error("Ordren kunne ikke kobles.");
   return reply({orderId:order.id,orderNumber:order.number});
  }
  const vat=await tripletexRead("/ledger/vatType?count=500&typeOfVat=OUTGOING",session,connection.environment);
  if(!Array.isArray(vat.values)||vat.values.length>=500)return fail("MVA-listen fra Tripletex kunne ikke kontrolleres.");
  const mapped=prepareTripletexDraftOrder(invoice,vat.values,osloDateKey(new Date()));
  if(mapped.error)return fail(mapped.error);
  const customerResult=await transferTripletexCustomer(s,customer,link,session,connection.environment,{forEhf:true});
  if(customerResult.error)return fail(customerResult.error);

  const timestamp=new Date().toISOString();
  const claim=await s.from("invoice_drafts")
   .update({tripletex_order_started_at:timestamp,updated_at:timestamp})
   .eq("id",input.id).eq("updated_at",invoice.updated_at).eq("status","draft")
   .is("invoice_number",null).is("split_group_id",null).eq("automatic_send",false)
   .is("auto_send_state",null).is("planned_send_on",null).is("tripletex_order_started_at",null)
   .select("tripletex_order_started_at").maybeSingle();
  if(claim.error)throw claim.error;
  if(!claim.data)return fail("Kladden er endret eller overføringen er allerede startet. Oppdater siden.");
  startedAt=claim.data.tripletex_order_started_at;

  let order;
  try{
   order=await tripletexCreateDraftOrder({...mapped.order,customer:{id:customerResult.id}},session,connection.environment);
  }catch(error){
   if(error instanceof TripletexApiError&&[400,401,403,404,422,429].includes(error.status)){
    const released=await s.from("invoice_drafts")
     .update({tripletex_order_started_at:null,updated_at:new Date().toISOString()})
     .eq("id",input.id).eq("tripletex_order_started_at",startedAt).is("tripletex_order_id",null)
     .select("id").maybeSingle();
    if(released.data)return fail(error.message);
   }
   throw error;
  }

  const saved=await s.from("invoice_drafts")
   .update({tripletex_order_id:order.id,tripletex_order_number:order.number||null})
   .eq("id",input.id).eq("tripletex_order_started_at",startedAt)
   .select("tripletex_order_id").maybeSingle();
  if(!saved.data||saved.error)throw Error("Ordre-ID kunne ikke lagres.");
  return reply({orderId:order.id,orderNumber:order.number});
 }catch(error){
  if(startedAt)return fail("Overføringen må kontrolleres i Tripletex. Se etter referanse Aadland "+input.id+" i ordreoversikten.");
  return fail(error instanceof TripletexApiError?error.message:"Kunne ikke klargjøre overføring til Tripletex.",503);
 }
}
