import type {Transaction,Category} from '../types';
import {budgetTransactionDay,cents} from './budgetFinancialMath.ts';
import {isSavingsTransfer} from './savingsSync.ts';
import {sameReconcileSnapshot} from './alfaStatementReconcile.ts';
import {isCategoryForType} from './categoryCatalog.ts';
export type EditProposal={before:Transaction;patch:{category?:string;note?:string}};
const bad=()=>new Error('Не удалось однозначно определить безопасное исправление. Уточните операцию.');
const norm=(s:string)=>s.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').trim();
const eligible=(r:Transaction)=>!isSavingsTransfer(r)&&!r.projectId&&!r.linkedGoalId&&!r.linkedDebtId&&!r.linkedExpenseId&&!r.savingsAccountScope&&!r.externalSavingsConfirmed;
export function validateAssistantEdit(before:Transaction,patch:EditProposal['patch'],categories:readonly Category[],ownerId:string){
 if(!ownerId||before.memberId!==ownerId||!eligible(before)||!patch||!Object.keys(patch).length||Object.keys(patch).some(k=>!['category','note'].includes(k)))throw bad();
 if(patch.category!==undefined&&(['transfer','transfer_savings','savings'].includes(patch.category)||!isCategoryForType(patch.category,categories,before.type)))throw bad();
 if(patch.note!==undefined&&(typeof patch.note!=='string'||!patch.note.trim()||patch.note.length>500))throw bad();
 const after={...before,...patch};
 if(patch.category!==undefined&&patch.category!==before.category){
  const selected=categories.find(c=>c.id===patch.category)!;
  if(selected.parentId){if(!categories.some(c=>c.id===selected.parentId))throw bad();after.subcategory=selected.label;}
  else delete after.subcategory;
 }
 if(!eligible(after)||sameReconcileSnapshot(before,after))throw bad();
 return after;
}
export function planAssistantEdit(raw:any,rows:readonly Transaction[],categories:readonly Category[],ownerId:string|undefined):EditProposal{
 if(!raw||!ownerId||!raw.match||!raw.patch||Object.keys(raw.match).some(k=>!['date','amount','term','type'].includes(k)))throw bad();
 const {date,amount,term,type}=raw.match;
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof amount!=='number'||!Number.isFinite(amount)||amount<=0||Math.abs(amount*100-cents(amount))>0.000001||!['expense','income'].includes(type)||typeof term!=='string'||!term.trim()||term.length>120)throw bad();
 const matches=rows.filter(r=>r.memberId===ownerId&&budgetTransactionDay(r.date)===date&&cents(r.amount)===cents(amount)&&r.type===type&&norm([r.note,r.payee,r.rawNote].filter(Boolean).join(' ')).includes(norm(term)));
 if(matches.length!==1)throw bad();
 const patch=raw.patch;
 if(typeof patch!=='object'||Array.isArray(patch))throw bad();
 validateAssistantEdit(matches[0],patch,categories,ownerId);
 return {before:{...matches[0]},patch:{...patch}};
}
export function assertAssistantEditUnchanged(expected:Transaction,current:Transaction){
 if(!sameReconcileSnapshot(expected,current))throw new Error('Операция изменилась. Выполните поиск заново.');
}
