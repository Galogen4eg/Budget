import {collection,doc,getDocsFromServer,getDocFromServer,onSnapshot,runTransaction} from 'firebase/firestore';
import {auth,db} from '../firebase';
import type {Transaction} from '../types';
import type {AlfaReviewEntry,AlfaReviewPlanRow,AlfaReviewReason} from './alfaReviewPlan';
import {isAlfaOwnAccountText,isAlfaSavingsEnabled,parseAlfaSavingsRule,sameAlfaSavingsRule,type AlfaSavingsContext} from './alfaSavingsRule';
import {assertSavingsTransferOpening,savingsAccountOpeningKey} from './savingsAccount';
import {budgetTransactionDay} from './budgetFinancialMath';

const inbox=(fid:string,uid:string)=>collection(db,'families',fid,'members',uid,'alfaReview');
const transactionRef=(fid:string,id:string)=>doc(db,'families',fid,'transactions',id);
function assertAuth(uid:string){if(!uid||auth.currentUser?.uid!==uid)throw new Error('ALFA_REVIEW_AUTH');}
function assertOwner(row:Transaction,memberId:string){if(row.memberId!==memberId)throw new Error('ALFA_REVIEW_OWNER');}
export function subscribeAlfaReview(fid:string,uid:string,receive:(rows:AlfaReviewEntry[])=>void,failed:()=>void){
 return onSnapshot(inbox(fid,uid),{includeMetadataChanges:true},snapshot=>{
  if(!snapshot.metadata.fromCache&&!snapshot.metadata.hasPendingWrites)receive(snapshot.docs.map(d=>d.data() as AlfaReviewEntry));
 },failed);
}
// Read both records before writing; an existing saved transaction always wins.
// Previously queued rows are not silently recategorized or duplicated on retries.
export async function stageAlfaReview(fid:string,uid:string,memberId:string,plan:readonly AlfaReviewPlanRow[],assertScope:()=>void=()=>{},autoSavings?:AlfaSavingsContext){
 assertAuth(uid);
 const created:Transaction[]=[];
 for(const {row,reason} of plan){
  assertScope();assertAuth(uid);assertOwner(row,memberId);
  const savedRef=transactionRef(fid,row.id),pendingRef=doc(inbox(fid,uid),row.id);
  const outcome=await runTransaction(db,async tx=>{
   assertScope();assertAuth(uid);
   const [saved,pending]=await Promise.all([tx.get(savedRef),tx.get(pendingRef)]);
   if(saved.exists()){
    assertOwner(saved.data() as Transaction,memberId);
    if(pending.exists())tx.delete(pendingRef);
    return 'existing';
   }
   if(pending.exists()){
    assertOwner((pending.data() as AlfaReviewEntry).row,memberId);
    return 'queued';
   }
   let effectiveRow=row;
   let effectiveReason:AlfaReviewReason|null=reason;
   if(row.savingsAccountScope){
    // Re-read user mapping, family policy, profile and opening inside the
    // transaction; a stale/disabled mapping or invalid opening goes to review.
    const scope=row.savingsAccountScope;
    const configRef=scope==='personal'?doc(db,'families',fid,'members',uid,'config','settings'):doc(db,'families',fid,'config','settings');
    const [user,family,profile,config]=await Promise.all([tx.get(doc(db,'users',uid)),tx.get(doc(db,'families',fid)),tx.get(doc(db,'families',fid,'members',memberId)),tx.get(configRef)]);
    const household=family.data();
    let valid=Boolean(!reason&&autoSavings?.uid===uid&&isAlfaSavingsEnabled(autoSavings.rule)&&autoSavings.rule.scope===scope&&autoSavings.rule.familyId===fid&&
      user.data()?.familyId===fid&&sameAlfaSavingsRule(parseAlfaSavingsRule(user.data()?.alfaSavingsRule,fid),autoSavings.rule)&&
      household?.members?.includes(uid)&&profile.data()?.userId===uid&&!(scope==='shared'&&household?.budgetPolicy==='personal')&&
      isAlfaOwnAccountText(row.rawNote)&&row.category==='transfer');
    try{assertSavingsTransferOpening(row,config.data()?.[savingsAccountOpeningKey(scope)],budgetTransactionDay(new Date().toISOString())??'');}catch{valid=false;}
    if(!valid){const {savingsAccountScope:_scope,...ordinary}=row;effectiveRow={...ordinary,category:'savings'};effectiveReason='savings';}
   }
   assertScope();assertAuth(uid);
   if(effectiveReason){
    const entry:AlfaReviewEntry={id:row.id,row:effectiveRow,reason:effectiveReason,createdAt:new Date().toISOString()};
    tx.set(pendingRef,entry);return 'queued';
   }
   tx.set(savedRef,{...effectiveRow,userId:uid});return 'created';
  });
  if(outcome==='created')created.push({...row,userId:uid});
 }
 return created;
}
// Reconcile only the exact bank IDs whose saved transaction is verified on the server.
// Missing stable IDs (including possible legacy duplicates) are NOT acknowledged.
export async function verifyAlfaReview(fid:string,uid:string,memberId:string,ids:readonly string[],createdIds:ReadonlySet<string>,assertScope:()=>void=()=>{}){
 assertAuth(uid);
 let created=0,existing=0,queued=0,unverified=0;
 for(let i=0;i<ids.length;i+=10){
  assertScope();assertAuth(uid);
  const pairs=await Promise.all(ids.slice(i,i+10).map(async id=>({
   id,saved:await getDocFromServer(transactionRef(fid,id)),
   pending:await getDocFromServer(doc(inbox(fid,uid),id))
  })));
  for(const {id,saved,pending} of pairs){
   if(saved.exists()){
    assertOwner(saved.data() as Transaction,memberId);
    if(pending.exists())await removeSavedAlfaReview(fid,uid,memberId,[id],assertScope);
    if(createdIds.has(id))created++;else existing++;
   }
   else if(pending.exists()){assertOwner((pending.data() as AlfaReviewEntry).row,memberId);queued++;}
   else unverified++;
  }
 }
 return {requested:ids.length,created,existing,queued,unverified};
}
export async function removeSavedAlfaReview(fid:string,uid:string,memberId:string,ids:readonly string[],assertScope:()=>void=()=>{}){
 for(const id of ids){
  if(!/^alfa_[a-f0-9]{40}$/.test(id))continue;
  assertAuth(uid);
  const pendingRef=doc(inbox(fid,uid),id);
  await runTransaction(db,async tx=>{
   assertScope();assertAuth(uid);
   const pending=await tx.get(pendingRef);
   if(!pending.exists())return;
   const saved=await tx.get(transactionRef(fid,id));
   assertOwner((pending.data() as AlfaReviewEntry).row,memberId);
   if(saved.exists()){assertOwner(saved.data() as Transaction,memberId);tx.delete(pendingRef);}
  });
 }
}
export async function readAlfaReviewCount(fid:string,uid:string,memberId:string){
 assertAuth(uid);
 const snapshot=await getDocsFromServer(inbox(fid,uid));
 const result=await verifyAlfaReview(fid,uid,memberId,snapshot.docs.map(d=>d.id),new Set());
 return result.queued;
}
