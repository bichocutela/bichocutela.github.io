import { nrdAuth, nrdDb } from "./firebase";
import { doc, getDocFromServer, runTransaction } from "firebase/firestore";
import { remoteRequest } from "./nrdRemote";
import { daysInMonth, registeredEmail, walletPath } from "./daysOffWalletPolicy";
export * from "./daysOffWalletPolicy";
function owner(uid:string) {
  const user=nrdAuth.currentUser;
  if (!user || user.uid!==uid || user.isAnonymous || !registeredEmail(user.email)) throw Error("A sessão mudou. Entre novamente.");
  return user;
}
export type MonthSnapshot={days:number[];updatedAt:number|null};
function parseMonth(raw:Record<string,unknown>|undefined,month:string):MonthSnapshot {
  if(!raw)return {days:[],updatedAt:null};
  if(!Array.isArray(raw.days)||typeof raw.updatedAt!=="number"||!Number.isSafeInteger(raw.updatedAt)) throw Error("Folgas indisponíveis.");
  const max=daysInMonth(month);
  if(raw.days.some(d=>!Number.isInteger(d)||d<1||d>max))throw Error("Folgas inválidas.");
  return {days:Array.from(new Set(raw.days as number[])).sort((a,b)=>a-b),updatedAt:raw.updatedAt};
}
export async function ensurePersonalAccess(uid:string){
  owner(uid);
  const access=await remoteRequest("nrd-promotion-control",{operation:"access"},"",uid);
  owner(uid);
  if(access.enabled!==true)throw Error("Esta conta NRD não está ativa.");
}
export async function loadDays(uid:string,month:string) {
  owner(uid);daysInMonth(month);
  const snapshot=await getDocFromServer(doc(nrdDb,"manual_days_off",uid,"months",month));
  owner(uid);return parseMonth(snapshot.data(),month);
}
export async function saveDays(uid:string,month:string,days:number[],previous:MonthSnapshot) {
  owner(uid);const max=daysInMonth(month);
  if(days.some(d=>!Number.isInteger(d)||d<1||d>max))throw Error("Datas inválidas.");
  const next=Array.from(new Set(days)).sort((a,b)=>a-b);
  const ref=doc(nrdDb,"manual_days_off",uid,"months",month);
  const updatedAt=await runTransaction(nrdDb,async tx=>{
    owner(uid);const current=parseMonth((await tx.get(ref)).data(),month);owner(uid);
    if(current.updatedAt!==previous.updatedAt||JSON.stringify(current.days)!==JSON.stringify(previous.days))throw Error("As folgas mudaram em outro aparelho. Cancele e atualize a tela antes de salvar.");
    const timestamp=Math.max(Date.now(),(current.updatedAt??0)+1);
    tx.set(ref,{days:next,updatedAt:timestamp});return timestamp;
  });
  owner(uid);return {days:next,updatedAt};
}
export type WalletResult={enabled?:boolean;hasUpcoming?:boolean;alreadySaved?:boolean;saveUrl?:string;result?:string};
export async function walletRequest(uid:string,action:"status"|"add"|"sync-saved"):Promise<WalletResult>{
  const user=owner(uid);
  const output=await remoteRequest(walletPath(user.email!,action),{},"",uid);
  owner(uid);return output;
}

// A concurrent save or scheduled refresh may hold the per-owner lease.
// Retry the same object; never generate a fresh link in response to a folga edit.
export async function syncWalletAfterSave(uid:string):Promise<WalletResult> {
  for(const delay of [0,1000,3000,6000]){
    if(delay)await new Promise(resolve=>window.setTimeout(resolve,delay));
    owner(uid);
    try { return await walletRequest(uid,"sync-saved"); }
    catch(e){if((e as {code?:string})?.code!=="WALLET_RETRY")throw e;}
  }
  return {result:"pending"};
}
