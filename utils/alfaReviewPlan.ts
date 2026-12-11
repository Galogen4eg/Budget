import type { Transaction } from '../types';
import { isEligibleForImport } from './importSafety.ts';
import { isSavingsTransfer } from './savingsSync.ts';
import {isAlfaOwnAccountText,isAlfaSavingsEnabled,type AlfaSavingsContext} from './alfaSavingsRule.ts';
export type AlfaReviewReason='category'|'savings';
export type AlfaReviewPlanRow={row:Transaction;reason:AlfaReviewReason|null};
export type AlfaReviewEntry={id:string;row:Transaction;reason:AlfaReviewReason;createdAt:string};
export type AlfaReviewResult={fileSha256:string;requested:number;created:number;existing:number;queued:number;unverified:number;emptyVerified?:true};
type ImportCategory={id:string;parentId?:string;transactionType?:'income'|'expense'};
export function planAlfaReview(rows:readonly Transaction[],categories:readonly ImportCategory[],memberId:string,autoSavings?:AlfaSavingsContext):AlfaReviewPlanRow[]{
 if(!memberId||!rows.length)throw new Error('Invalid import owner or empty statement');
 const ids=new Set<string>();
 return rows.map(source=>{
  if(!/^alfa_[a-f0-9]{40}$/.test(source.id)||ids.has(source.id)||source.memberId!==memberId||
     !['income','expense'].includes(source.type)||!Number.isFinite(source.amount)||source.amount<=0||
     !Number.isSafeInteger(Math.round(source.amount*100))||Math.abs(source.amount*100-Math.round(source.amount*100))>0.000001||
     typeof source.date!=='string'||!Number.isFinite(Date.parse(source.date))||typeof source.note!=='string'||
     typeof source.category!=='string')throw new Error('Invalid Alfa review row');
  ids.add(source.id);
  const auto=Boolean(autoSavings&&isAlfaSavingsEnabled(autoSavings.rule)&&source.savingsAccountScope===autoSavings.rule.scope&&source.category==='transfer'&&isAlfaOwnAccountText(source.rawNote)&&!source.linkedGoalId&&!source.linkedExpenseId&&!source.linkedDebtId&&!source.externalSavingsConfirmed);
  const reason:AlfaReviewReason|null=auto?null:isSavingsTransfer(source)||source.externalSavingsConfirmed===true||isAlfaOwnAccountText(source.rawNote)?'savings':!isEligibleForImport(source,categories)?'category':null;
  const row:Transaction={id:source.id,memberId,type:source.type,amount:source.amount,date:source.date,note:source.note,category:reason==='savings'&&isAlfaOwnAccountText(source.rawNote)?'savings':source.category,
   ...(auto?{savingsAccountScope:autoSavings!.rule.scope}:{}),
   ...(typeof source.rawNote==='string'?{rawNote:source.rawNote}:{}),
   ...(typeof source.payee==='string'?{payee:source.payee}:{}),
   ...(typeof source.subcategory==='string'?{subcategory:source.subcategory}:{})};
  return {row,reason};
 });
}
export function assertAlfaReviewResult(result:AlfaReviewResult,sha:string):void{
 if(!/^[a-f0-9]{64}$/.test(sha)||result.fileSha256!==sha||
    ![result.requested,result.created,result.existing,result.queued,result.unverified].every(n=>Number.isSafeInteger(n)&&n>=0)||
    (result.requested===0?result.emptyVerified!==true:result.emptyVerified!==undefined)||result.created+result.existing+result.queued+result.unverified!==result.requested)
  throw new Error('Invalid review result');
}
