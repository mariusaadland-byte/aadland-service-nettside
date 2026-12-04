import {NextResponse} from "next/server";
import {getAdminUser} from "../../../../../../lib/auth";
import {sameOriginGuard} from "../../../../../../lib/requestGuard";
import {db} from "../../../../../../lib/supabase";
import {syncTripletexDraftInvoiceStatus} from "../../../../../../lib/tripletexDraftInvoiceStatus";

export const maxDuration=90;

export async function POST(req){
 const denied=sameOriginGuard(req);if(denied)return denied;
 const user=await getAdminUser();
 if(user?.role!=="owner"||process.env.VERCEL_ENV!=="production")
  return NextResponse.json({error:"Ingen tilgang til å oppdatere Tripletex-status."},{status:403});
 const s=db();
 if(!s)return NextResponse.json({error:"Databasen er utilgjengelig."},{status:503});
 try{
  await syncTripletexDraftInvoiceStatus(s);
  const invoices=[];
  for(let offset=0;;offset+=500){
   const {data,error}=await s.from("invoice_drafts")
    .select("id,tripletex_invoice_number,tripletex_invoice_date")
    .not("tripletex_invoice_number","is",null).order("id").range(offset,offset+499);
   if(error||!Array.isArray(data))throw Error("Statusoversikten kunne ikke leses.");
   invoices.push(...data);
   if(data.length<500)break;
  }
  return NextResponse.json({invoices});
 }
 catch{return NextResponse.json({error:"Fakturastatus fra Tripletex kunne ikke oppdateres."},{status:503});}
}
