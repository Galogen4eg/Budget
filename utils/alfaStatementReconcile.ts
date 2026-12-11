import type {Transaction} from '../types';
import {isAlfaFormatConflict} from './alfaFormatConflicts.ts';
import {isSavingsTransfer} from './savingsSync.ts';

export const RECONCILE_MAX_PAIRS=40;
const metadataKeys=['category','subcategory','note','payee'] as const;
const safeKeys=new Set(['id','memberId','userId','type','amount','date','rawNote',...metadataKeys,'projectId','linkedGoalId','linkedExpenseId','linkedDebtId','externalSavingsConfirmed','savingsAccountScope']);
const stable=(id:string)=>/^alfa_[a-f0-9]{40}$/.test(id);
const bucket=(r:Transaction)=>JSON.stringify([r.memberId,Date.parse(r.date),Math.round(r.amount*100),r.type]);
const valid=(r:Transaction)=>stable(r.id)&&!!r.memberId&&Number.isFinite(Date.parse(r.date))&&Number.isSafeInteger(Math.round(r.amount*100))&&r.amount>0&&Math.abs(r.amount*100-Math.round(r.amount*100))<0.000001&&['expense','income'].includes(r.type)&&typeof r.rawNote==='string'&&typeof r.note==='string'&&typeof r.category==='string';
export function sameBankIdentity(a:Transaction,b:Transaction){
 return valid(a)&&valid(b)&&a.id===b.id&&bucket(a)===bucket(b)&&a.rawNote===b.rawNote;
}
export function ordinaryReconcileRow(row:Transaction){
 return valid(row)&&!isSavingsTransfer(row)&&!row.projectId&&!row.linkedGoalId&&!row.linkedDebtId&&!row.linkedExpenseId&&!row.savingsAccountScope&&!row.externalSavingsConfirmed&&Object.keys(row).every(k=>safeKeys.has(k));
}
export type AlfaReconcilePair={retain:Transaction;duplicate:Transaction;metadataDiff:boolean};
export type AlfaReconcileChoice={pair:AlfaReconcilePair;metadata:'retain'|'duplicate'};
export type AlfaReconcileReport={statementCount:number;exactCount:number;missingCount:number;ambiguousCount:number;pairs:AlfaReconcilePair[]};
export function metadataDiffers(a:Transaction,b:Transaction){
 return metadataKeys.some(k=>(a[k]??null)!==(b[k]??null));
}
export function planAlfaStatementReconcile(statement:readonly Transaction[],saved:readonly Transaction[],memberId:string):AlfaReconcileReport{
 if(!memberId||!statement.length||statement.some(r=>!valid(r)||r.memberId!==memberId)||new Set(statement.map(r=>r.id)).size!==statement.length)throw new Error('Выписка не позволяет надёжно определить банковские операции.');
 const own=saved.filter(r=>r.memberId===memberId&&stable(r.id));
 if(new Set(own.map(r=>r.id)).size!==own.length)throw new Error('История операций неоднозначна.');
 const ids=new Map(own.map(r=>[r.id,r]));
 const bankIds=new Set(statement.map(r=>r.id));
 const exact=statement.filter(r=>{const current=ids.get(r.id);return current&&sameBankIdentity(r,current);});
 const exactIds=new Set(exact.map(r=>r.id));
 const bankGroups=new Map<string,Transaction[]>();
 const savedGroups=new Map<string,Transaction[]>();
 for(const [rows,map] of [[statement,bankGroups],[own,savedGroups]] as const){
  for(const row of rows){const key=bucket(row);const list=map.get(key);if(list)list.push(row);else map.set(key,[row]);}
 }
 const pairs:AlfaReconcilePair[]=[];let ambiguousCount=0;
 for(const [key,bankRows] of bankGroups){
  const current=savedGroups.get(key)??[];
  const unmatched=current.filter(r=>!bankIds.has(r.id));
  if(!unmatched.length)continue;
  // Only fully represented, one-to-one buckets can be offered for deletion.
  // Same-day equal purchases or incomplete coverage remain manual review.
  if(bankRows.length!==1||current.length!==2||unmatched.length!==1||!bankRows.every(r=>exactIds.has(r.id))){ambiguousCount+=unmatched.length;continue;}
  const retain=ids.get(bankRows[0].id)!,duplicate=unmatched[0];
  if(!isAlfaFormatConflict(retain,duplicate)||!ordinaryReconcileRow(retain)||!ordinaryReconcileRow(duplicate)){ambiguousCount+=unmatched.length;continue;}
  pairs.push({retain:{...retain},duplicate:{...duplicate},metadataDiff:metadataDiffers(retain,duplicate)});
 }
 pairs.sort((a,b)=>Date.parse(a.retain.date)-Date.parse(b.retain.date)||a.retain.id.localeCompare(b.retain.id));
 return {statementCount:statement.length,exactCount:exact.length,missingCount:statement.length-exact.length,ambiguousCount,pairs};
}
function snapshot(row:Transaction){return JSON.stringify(Object.entries(row).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)));}
export function sameReconcileSnapshot(a:Transaction,b:Transaction){return snapshot(a)===snapshot(b);}
export function validateReconcileChoices(choices:readonly AlfaReconcileChoice[],fresh:AlfaReconcileReport){
 if(!choices.length||choices.length>RECONCILE_MAX_PAIRS)throw new Error('Выберите от 1 до '+RECONCILE_MAX_PAIRS+' пар.');
 const used=new Set<string>();
 const candidates=new Map(fresh.pairs.map(p=>[p.duplicate.id,p]));
 for(const choice of choices){
  const {pair,metadata}=choice;
  const current=candidates.get(pair.duplicate.id);
  if(!current||!sameReconcileSnapshot(current.retain,pair.retain)||!sameReconcileSnapshot(current.duplicate,pair.duplicate)||!['retain','duplicate'].includes(metadata)||used.has(pair.retain.id)||used.has(pair.duplicate.id))throw new Error('История изменилась. Выполните сверку заново.');
  used.add(pair.retain.id);used.add(pair.duplicate.id);
 }
}
export function reconcileMetadata(choice:AlfaReconcileChoice){
 const patch:Partial<Record<typeof metadataKeys[number],string|null>>={};
 if(choice.metadata==='duplicate'){
  for(const k of metadataKeys){
   const value=choice.pair.duplicate[k]??null;
   if(value!==(choice.pair.retain[k]??null))patch[k]=value;
  }
 }
 return patch;
}
export function reconcileDelta(choices:readonly AlfaReconcileChoice[]){
 return choices.reduce((sum,c)=>sum+(c.pair.duplicate.type==='expense'?1:-1)*Math.round(c.pair.duplicate.amount*100),0)/100;
}
