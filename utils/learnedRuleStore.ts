import {doc,runTransaction,deleteField} from 'firebase/firestore';
import type {Transaction as FirestoreTransaction} from 'firebase/firestore';
import {auth,db} from '../firebase';
import type {LearnedRule,Category,Transaction} from '../types';
import {cleanForFirestore} from './db';
import {assertLearnedRule,assertLearnedRuleScope,emptyLearnedRuleResult,planLearnedRuleRow,validLearnedRuleId,type LearnedRuleScope,type LearnedRuleApplication,type LearnedRuleResult} from './learnedRuleMutation';

function guard(input:LearnedRuleScope,assertCurrent:()=>void){assertCurrent();if(auth.currentUser?.uid!==input.uid)throw new Error('Область бюджета изменилась.');}
async function readScope(input:LearnedRuleScope,tx:FirestoreTransaction,assertCurrent:()=>void){
 guard(input,assertCurrent);
 const [family,profile]=await Promise.all([tx.get(doc(db,'families',input.familyId)),tx.get(doc(db,'families',input.familyId,'members',input.memberId))]);
 guard(input,assertCurrent);assertLearnedRuleScope(input,auth.currentUser?.uid,family.data(),profile.data());
}
async function readCategory(input:LearnedRuleScope,tx:FirestoreTransaction,categoryId:string,assertCurrent:()=>void){
 const categories:Category[]=[];const seen=new Set<string>();let id:string|undefined=categoryId;
 while(id){
  guard(input,assertCurrent);
  if(!validLearnedRuleId(id)||seen.has(id)||seen.size>=16)throw new Error('Некорректная иерархия категорий.');
  seen.add(id);
  const snap=await tx.get(doc(db,'families',input.familyId,'categories',id));
  const category=snap.exists()?{...snap.data(),id:snap.id} as Category:null;
  if(!category||typeof category.label!=='string'||!category.label.trim())throw new Error('Категория правила изменилась.');
  categories.push(category);id=category.parentId;
 }
 return categories;
}
const fingerprint=(value:unknown):string=>JSON.stringify(Object.entries(value as Record<string,unknown>).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)));
const ruleRef=(input:LearnedRuleScope,id:string)=>input.policy==='personal'?doc(db,'families',input.familyId,'members',input.uid,'rules',id):doc(db,'families',input.familyId,'rules',id);
/** Persist only the one requested rule, not a stale snapshot of every rule. */
export async function appendLearnedRule(input:LearnedRuleScope,rule:LearnedRule,assertCurrent:()=>void):Promise<void>{
 assertLearnedRule(rule);guard(input,assertCurrent);
 const ref=ruleRef(input,rule.id);
 await runTransaction(db,async tx=>{
  await readScope(input,tx,assertCurrent);await readCategory(input,tx,rule.categoryId,assertCurrent);
  const existing=await tx.get(ref);guard(input,assertCurrent);
  const next=cleanForFirestore(rule);
  if(existing.exists()){
   if(fingerprint(existing.data())!==fingerprint(next))throw new Error('Правило уже существует с другими параметрами.');
   return;
  }
  tx.set(ref,next);
 });
 guard(input,assertCurrent);
}
/** Only previously matched, authorized document references are read. A new
 * match outside that known scope is not silently selected for history repair. */
export async function applyLearnedRuleToExistingTransactions(input:LearnedRuleApplication,assertCurrent:()=>void):Promise<LearnedRuleResult>{
 assertLearnedRule(input.rule);guard(input,assertCurrent);
 const ids=[...new Set(input.candidateIds)];if(ids.some(id=>!validLearnedRuleId(id)))throw new Error('Некорректная операция.');
 const result=emptyLearnedRuleResult();
 // Keep server reads/writes bounded without extending the candidate set.
 for(let offset=0;offset<ids.length;offset+=40){
  const subset=ids.slice(offset,offset+40);
  try{
   guard(input,assertCurrent);
   const batchResult=await runTransaction(db,async tx=>{
    await readScope(input,tx,assertCurrent);
    const categories=await readCategory(input,tx,input.rule.categoryId,assertCurrent);
    const savedRule=await tx.get(ruleRef(input,input.rule.id));
    if(!savedRule.exists()||fingerprint(savedRule.data())!==fingerprint(cleanForFirestore(input.rule)))throw new Error('Сохранённое правило изменилось.');
    const targets=await Promise.all(subset.map(async id=>{const ref=doc(db,'families',input.familyId,'transactions',id);return {ref,snap:await tx.get(ref)};}));
    const counts=emptyLearnedRuleResult();
    for(const {ref,snap} of targets){
     const row=snap.exists()?{...snap.data(),id:snap.id} as Transaction:null;
     const plan=planLearnedRuleRow(row,input.rule,categories,input);
     counts[plan.status]++;
     if(plan.status==='changed'){
      const {subcategory,...patch}=plan.patch;
      tx.update(ref,{...patch,...(subcategory!==undefined?{subcategory:subcategory===null?deleteField():subcategory}:{})});
     }
    }
    guard(input,assertCurrent);return counts;
   });
   for(const key of Object.keys(result) as (keyof LearnedRuleResult)[])result[key]+=batchResult[key];
   guard(input,assertCurrent);
  }catch(error){
   // A previous confirmed chunk is never repeated or rolled back; the failed
   // chunk is not acknowledged, and no subsequent chunk is attempted.
   const accounted=result.changed+result.unchanged+result.missing+result.skipped;
   if(accounted<=offset)result.denied+=subset.length;
   result.unprocessed=ids.length-accounted-result.denied;
   return result;
  }
 }
 return result;
}
