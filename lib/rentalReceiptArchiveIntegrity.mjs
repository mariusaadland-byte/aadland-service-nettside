import {createHash,timingSafeEqual} from "node:crypto";
// Pure archive validation; no database access or production activation.
export function receiptArchiveDocument({documentNumber,bytes}={}){
 const number=typeof documentNumber==="bigint"?documentNumber:typeof documentNumber==="string"&&/^[1-9][0-9]{0,18}$/.test(documentNumber)?BigInt(documentNumber):Number.isSafeInteger(documentNumber)?BigInt(documentNumber):0n;
 if(number<=0n||number>9223372036854775807n||!(bytes instanceof Uint8Array))return null;
 const pdf=Buffer.from(bytes);
 if(pdf.length<16||pdf.length>1048576||pdf.subarray(0,5).toString("ascii")!=="%PDF-")return null;
 return {documentNumber:number.toString(),bytes:pdf,digest:createHash("sha256").update(pdf).digest("hex")};
}
export function verifyReceiptArchiveDocument({documentNumber,bytes,digest}={}){
 if(typeof digest!=="string"||!/^[a-f0-9]{64}$/.test(digest))return false;
 const doc=receiptArchiveDocument({documentNumber,bytes});
 return !!doc&&timingSafeEqual(Buffer.from(doc.digest,"hex"),Buffer.from(digest,"hex"));
}
