import {NextResponse} from "next/server";
import {cronGuard} from "../../../../lib/cronAuth";
import {db} from "../../../../lib/supabase";
import {syncTripletexDraftInvoiceStatus} from "../../../../lib/tripletexDraftInvoiceStatus";

export const dynamic="force-dynamic";
export const maxDuration=90;

export async function GET(req){
 const denied=cronGuard(req);if(denied)return denied;
 if(process.env.VERCEL_ENV!=="production")return NextResponse.json({skipped:true});
 const s=db();
 if(!s)return NextResponse.json({error:"Databasen er utilgjengelig."},{status:503});
 try{return NextResponse.json(await syncTripletexDraftInvoiceStatus(s));}
 catch{return NextResponse.json({error:"Fakturastatus fra Tripletex kunne ikke oppdateres."},{status:503});}
}
