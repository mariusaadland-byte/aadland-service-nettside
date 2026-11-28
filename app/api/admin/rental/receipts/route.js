import {NextResponse} from "next/server";
import {getAdminUser,hasPermission} from "../../../../../lib/auth";
import {db} from "../../../../../lib/supabase";
import {receiptAdminAccessDraft} from "../../../../../lib/rentalReceiptAdminAccessDraft.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(request){
 const headers={"Cache-Control":"private, no-store"};
 if(!await getAdminUser()||!await hasPermission("canViewOrders"))return NextResponse.json({error:"Ingen tilgang"},{status:403,headers});
 if(process.env.RENTAL_RECEIPT_ARCHIVE_ENABLED!=="true")return NextResponse.json({error:"Kvitteringsarkivet er ikke aktivert"},{status:503,headers});
 try{
 const params=new URL(request.url).searchParams;
 const repository={
 async listMetadata(){
 const {data,error}=await db.from("rental_receipt_archive").select("identity,document_number,kind,amount_ore,currency,confirmed_at").order("confirmed_at",{ascending:false}).limit(100);
 if(error)throw error;
 return data;
 },
 async findDocument(identity){
 const {data,error}=await db.from("rental_receipt_archive").select("identity,document_number,document_bytes,document_digest").eq("identity",identity).maybeSingle();
 if(error)throw error;
 if(!data)return null;
 if(typeof data.document_bytes!=="string"||!/^\\x(?:[a-f0-9]{2})+$/i.test(data.document_bytes))throw new Error("Invalid archive bytes");
 return {...data,document_bytes:Buffer.from(data.document_bytes.slice(2),"hex")};
 }};
 const access=receiptAdminAccessDraft({authorize:async()=>true,repository});
 const result=params.has("identity")?await access.download(params.get("identity")):await access.list({kind:params.get("kind"),query:params.get("query")});
 if(result.bytes)return new Response(result.bytes,{status:result.status,headers:result.headers});
 return NextResponse.json(result.rows?{rows:result.rows}:{error:"Kvitteringen er ikke tilgjengelig"},{status:result.status,headers});
 }catch{return NextResponse.json({error:"Kvitteringsarkivet er ikke tilgjengelig"},{status:503,headers});}
}
