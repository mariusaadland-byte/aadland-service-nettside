import "server-only";
import {tripletexRead,tripletexCreateCustomer} from "./tripletexApi";
import {customerTransferKey,findTripletexCustomerForTransfer,tripletexCustomerPayload,validTripletexCustomerId} from "./tripletexCustomerSync";

export const cols={
 contact:"id,name,email,phone,address,customer_type,organization_number,updated_at",
 profile:"id,name,email,phone,address,updated_at"
};
export const sourceTable={contact:"admin_customer_contacts",profile:"customer_profiles"};
export function fromLocal(sourceType,row){
 return {
  sourceType,id:row.id,name:String(row.name||"").trim().slice(0,255),
  email:String(row.email||"").trim(),phone:String(row.phone||"").trim(),
  address:String(row.address||"").trim(),updatedAt:row.updated_at||null,
  customerType:sourceType==="contact"&&row.customer_type==="business"?"business":"private",
  organizationNumber:sourceType==="contact"?String(row.organization_number||""):""
 };
}
export async function getSource(s,sourceType,id){
 const {data,error}=await s.from(sourceTable[sourceType]).select(cols[sourceType]).eq("id",id).maybeSingle();
 if(error)throw Error("Kundekortet kunne ikke leses.");
 return data?fromLocal(sourceType,data):null;
}
export async function getLink(s,customer,environment){
 const {data,error}=await s.from("tripletex_customer_links")
  .select("status,tripletex_customer_id,last_error,linked_at,updated_at")
  .eq("source_type",customer.sourceType).eq("source_id",customer.id)
  .eq("environment",environment).maybeSingle();
 if(error)throw Error("Kunne ikke kontrollere tidligere kundeoverføringer.");
 return data;
}
export async function saveLink(s,customer,environment,remoteId){
 const {error}=await s.from("tripletex_customer_links").update({
  status:"linked",tripletex_customer_id:remoteId,last_error:null,
  linked_at:new Date().toISOString(),updated_at:new Date().toISOString()
 }).eq("source_type",customer.sourceType).eq("source_id",customer.id)
  .eq("environment",environment);
 if(error)throw Error("Tripletex kan ha opprettet kunden, men lagring av koblingen feilet. Kontroller manuelt.");
}
export async function findRemote(customer,session,environment,{includeInactive=false}={}){
 const key=customerTransferKey(customer);
 if(!key)return {state:"invalid",reason:"Legg inn kundenavn på kundekortet først."};
 const limit=key.kind==="name"?1000:100;
 const fields="&fields=id,name,organizationNumber,email,invoiceEmail,isInactive";
 const paths=key.kind==="name"?["/customer?count="+limit+fields]:
  (key.kind==="email"?["email","invoiceEmail"]:[key.kind])
   .map(field=>"/customer?"+field+"="+encodeURIComponent(key.value)+"&count="+limit+fields);
 const searches=includeInactive?paths.flatMap(path=>[path+"&isInactive=false",path+"&isInactive=true"]):paths;
 const results=await Promise.all(searches.map(path=>tripletexRead(path,session,environment)));
 if(results.some(result=>!Array.isArray(result.values)))
  throw Error("Tripletex returnerte ikke en gyldig kundeliste.");
 if(results.some(result=>result.values.length>=limit||Number(result.fullResultSize)>result.values.length))
  return {state:"review",reason:"Tripletex-søket er ufullstendig. Kontroller kunden før overføring."};
 const candidates=[...new Map(results.flatMap(result=>result.values)
  .map(row=>[row.id,row])).values()];
 const match=findTripletexCustomerForTransfer(customer,candidates);
 if(match.state==="existing"&&candidates.some(row=>Number(row.id)===match.id&&row.isInactive))
  return {state:"review",reason:"Kunden er inaktiv i Tripletex. Aktiver kundekortet før overføring."};
 return match;
}

export async function transferTripletexCustomer(s,customer,previous,session,environment,{forEhf=false}={}){
 let missingLinkedId=null;
 if(previous?.status==="linked"){
  const id=Number(previous.tripletex_customer_id);
  if(!validTripletexCustomerId(id))return {error:"Kundekoblingen mangler en gyldig Tripletex-ID."};
  if(!forEhf)return {id,existing:true};
  try{
   const remote=await tripletexRead("/customer/"+id+"?fields=id,organizationNumber,isInactive",session,environment);
   const key=customerTransferKey(customer);
   if(Number(remote.value?.id)!==id||remote.value?.isInactive||
    (key?.kind==="organizationNumber"&&String(remote.value.organizationNumber||"").replace(/\D/g,"")!==key.value))
    return {error:"Den koblede kunden i Tripletex må kontrolleres før kladden kan overføres."};
   return {id,existing:true};
  }catch(error){
   if(error?.name!=="TripletexApiError"||error.status!==404)throw error;
   missingLinkedId=id;
  }
 }
 const recovering=forEhf&&previous?.status==="needs_review"&&previous.tripletex_customer_id==null;
 if(previous&&!recovering&&!missingLinkedId)
  return {error:"Kunden har en uavklart overføring. Se status under Tripletex kundesynk."};
 const match=await findRemote(customer,session,environment,{includeInactive:forEhf});
 if(match.state==="review"||match.state==="invalid")return {error:match.reason};
 if(recovering){
  if(match.state!=="existing")
   return {error:"Forrige kundeoverføring er uavklart. Kontroller kunden under Tripletex kundesynk."};
  const now=new Date().toISOString();
  const result=await s.from("tripletex_customer_links").update({
   status:"linked",tripletex_customer_id:match.id,last_error:null,linked_at:now,updated_at:now
  }).eq("source_type",customer.sourceType).eq("source_id",customer.id).eq("environment",environment)
   .eq("status","needs_review").is("tripletex_customer_id",null).select("source_id").maybeSingle();
  if(result.error||!result.data)return {error:"Kundekoblingen er endret. Prøv kladdoverføringen igjen."};
  return {id:match.id,existing:true};
 }
 let payload;
 if(match.state==="new"){
  payload=tripletexCustomerPayload(customer);
  if(forEhf&&customer.customerType==="business"){
   if(!payload.organizationNumber||!payload.postalAddress)
    return {error:"Fyll inn organisasjonsnummer og full postadresse på kundekortet før EHF-overføring."};
   payload.invoiceSendMethod="EHF";
  }
 }
 const claim=missingLinkedId?await s.from("tripletex_customer_links").update({
  status:"processing",tripletex_customer_id:null,last_error:null,updated_at:new Date().toISOString()
 }).eq("source_type",customer.sourceType).eq("source_id",customer.id).eq("environment",environment)
  .eq("status","linked").eq("tripletex_customer_id",missingLinkedId).select("source_id").maybeSingle():
  await s.from("tripletex_customer_links").insert({
  source_type:customer.sourceType,source_id:customer.id,environment,status:"processing"
 });
 if(claim.error||missingLinkedId&&!claim.data){
  if(!claim.error||claim.error.code==="23505")return {error:"Kunden behandles allerede. Prøv kladdoverføringen igjen når den er ferdig."};
  throw Error("Kunne ikke sikre kundeoverføringen.");
 }
 try{
  const id=match.state==="existing"?match.id:await tripletexCreateCustomer(payload,session,environment);
  await saveLink(s,customer,environment,id);
  return {id,existing:match.state==="existing"};
 }catch(error){
  const reason=error?.name==="TripletexApiError"?error.message:"Fikk ikke bekreftet svar fra Tripletex.";
  await s.from("tripletex_customer_links").update({
   status:"needs_review",last_error:"Uavklart overføring. Kontroller Tripletex før nytt forsøk.",
   updated_at:new Date().toISOString()
  }).eq("source_type",customer.sourceType).eq("source_id",customer.id)
   .eq("environment",environment).eq("status","processing");
  return {error:"Kundeoverføringen er ikke bekreftet ("+reason+"). Kontroller kunden under Tripletex kundesynk."};
 }
}
