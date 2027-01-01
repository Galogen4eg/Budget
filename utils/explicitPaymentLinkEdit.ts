import type {Debt,MandatoryExpense,Transaction} from '../types';
import {allocatePaymentEvidence,budgetTransactionDay,cents,linkedPaymentAmountState} from './budgetFinancialMath.ts';
import {isSavingsTransfer} from './savingsSync.ts';

export type PaymentLinkTarget={billId:string;debtId?:string;label:string;amount:number;dueDay:number;debtLabel?:string};
export type ExplicitPaymentLinkPlan={sourceId:string;previous:PaymentLinkTarget|null;next:PaymentLinkTarget|null;previousImplicit:PaymentLinkTarget|null;nextImplicit:PaymentLinkTarget|null;patch:{linkedExpenseId:string|null;linkedDebtId:string|null}};
export type ExplicitPaymentLinkReview={source:Transaction;expectedSettings:Pick<import('../types').AppSettings,'mandatoryExpenses'|'manualPaidExpenses'>;expectedDebts:readonly Debt[];plan:ExplicitPaymentLinkPlan};
export type ExplicitPaymentLinkInput={source:Transaction;targetBillId:string|null;bills:readonly MandatoryExpense[];debts:readonly Debt[];manualPaidExpenses?:Record<string,string[]>;ownerId:string;asOfDay:string};
const fail=(reason:string):never=>{throw new Error(reason);};
const validId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=1500&&!id.includes('/')&&id!=='.'&&id!=='..';
const exactPositive=(n:number|undefined):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>0&&Number.isSafeInteger(cents(n))&&Math.abs(n*100-cents(n))<0.000001;
const unavailable='Связь недоступна или требует сверки в общем бюджете.';
const unsafe='Связь содержит историю ручной оплаты или данные долга требуют сверки.';
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical);
 if(value!==null&&typeof value==='object'){
  const fields=value as Record<string,unknown>;
  return Object.fromEntries(Object.keys(fields).sort().filter(k=>fields[k]!==undefined).map(k=>[k,canonical(fields[k])]));
 }
 return value;
}
const fingerprint=(value:unknown)=>JSON.stringify(canonical(value));
/** Exact expected row, including evidence-critical fields and any legacy metadata.
 * IDs derive from document refs, not a mutable field inside the document. */
export function assertExplicitLinkSourceUnchanged(expected:Transaction,current:Transaction){
 if(fingerprint(expected)!==fingerprint(current))fail('Операция изменилась. Откройте её заново.');
}
export function assertExplicitLinkCatalogUnchanged(expected:readonly Debt[],actual:readonly Debt[]){
 const sorted=(rows:readonly Debt[])=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
 if(fingerprint(sorted(expected))!==fingerprint(sorted(actual)))fail('Список долгов изменился. Откройте операцию заново.');
}
export function assertOrdinaryEditKeepsExplicitLinks(expected:Transaction,next:Pick<Transaction,'linkedExpenseId'|'linkedDebtId'>){
 if((expected.linkedExpenseId??null)!==(next.linkedExpenseId??null)||(expected.linkedDebtId??null)!==(next.linkedDebtId??null))fail('Изменяйте явную связь отдельно от других полей операции.');
}

/** No principal or payment flag changes. Only canonical existing graph:
 * ordinary standalone bill, or reciprocal bill/debt pair with equal schedule.
 * A debt-only/one-way legacy link is deliberately not auto-repaired. */
export function planExplicitPaymentLinkEdit(input:ExplicitPaymentLinkInput):ExplicitPaymentLinkPlan{
 const {source,targetBillId,bills,debts,manualPaidExpenses,ownerId,asOfDay}=input;
 if(!validId(ownerId)||!validId(source.id)||source.memberId!==ownerId)fail(unavailable);
 if(typeof source.note!=='string'||(source.rawNote!=null&&typeof source.rawNote!=='string')||typeof source.category!=='string'||!source.category.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(asOfDay))fail('Операция требует сверки.');
 const day=budgetTransactionDay(source.date);
 if(!day||day>asOfDay||source.type!=='expense'||!exactPositive(source.amount)||source.projectId||source.linkedGoalId||source.externalSavingsConfirmed===true||source.savingsAccountScope!==undefined||source.category==='transfer'||isSavingsTransfer(source))fail('Эту операцию нельзя привязать отдельно. Требуется сверка.');
 if(source.category==='debts'&&(!source.linkedExpenseId||targetBillId===null))fail('Для операций категории «Долги» неявное назначение требует отдельной сверки.');
 if((source.linkedExpenseId!=null&&!validId(source.linkedExpenseId))||(source.linkedDebtId!=null&&!validId(source.linkedDebtId)))fail(unavailable);
 if(new Set(bills.map(b=>b.id)).size!==bills.length||new Set(debts.map(d=>d.id)).size!==debts.length||bills.some(b=>!validId(b.id)||typeof b.name!=='string'||!b.name.trim()||(b.linkedDebtId!=null&&!validId(b.linkedDebtId))||(b.keywords!=null&&(!Array.isArray(b.keywords)||b.keywords.some(k=>typeof k!=='string'))))||debts.some(d=>!validId(d.id)||typeof d.name!=='string'||!d.name.trim()||(d.linkedExpenseId!=null&&!validId(d.linkedExpenseId))))fail('Каталог обязательств требует сверки.');
 const billTarget=(id:string):PaymentLinkTarget=>{
  const bill=bills.find(b=>b.id===id);
  if(!bill||bill.memberId!==ownerId||!exactPositive(bill.amount)||!Number.isInteger(bill.day)||bill.day<1||bill.day>31)fail(unavailable);
  if(Object.values(manualPaidExpenses??{}).some(ids=>!Array.isArray(ids)||ids.includes(id)))fail(unsafe);
  const related=debts.filter(d=>d.id===bill.linkedDebtId||d.linkedExpenseId===bill.id);
  if(!related.length&&!bill.linkedDebtId&&bill.expenseType!=='debt')return {billId:id,label:bill.name,amount:bill.amount,dueDay:bill.day};
  if(related.length!==1||!bill.linkedDebtId)fail(unavailable);
  const debt=related[0];
  if(debt.id!==bill.linkedDebtId||debt.linkedExpenseId!==bill.id||debt.memberId!==ownerId||bills.some(b=>b.id!==id&&b.linkedDebtId===debt.id))fail(unavailable);
  if(linkedPaymentAmountState(bill.amount,debt.monthlyPayment).amountMismatch||debt.paidThisMonth||debt.manualPaymentAdjustment||!exactPositive(debt.currentBalance)||!exactPositive(debt.totalAmount)||debt.currentBalance>debt.totalAmount)fail(unsafe);
  return {billId:id,debtId:debt.id,label:bill.name,amount:bill.amount,dueDay:bill.day,debtLabel:debt.name};
 };
 const logical=(tx:Transaction):PaymentLinkTarget|null=>{
  const allocation=allocatePaymentEvidence({bills,debts,transactions:[tx]});
  if(allocation.issues.some(issue=>issue.transactionId===tx.id))fail('Назначение операции неоднозначно или связь повреждена. Требуется сверка.');
  const hits=bills.filter(b=>allocation.byBill.get(b.id)?.rows.some(row=>row.id===tx.id));
  const debtHit=debts.filter(d=>allocation.byDebt.get(d.id)?.rows.some(row=>row.id===tx.id));
  if(hits.length!==1){if(hits.length||debtHit.length)fail(unavailable);return null;}
  return billTarget(hits[0].id);
 };
 let previous:PaymentLinkTarget|null=null,previousImplicit:PaymentLinkTarget|null=null;
 if(source.linkedExpenseId||source.linkedDebtId){
  if(!validId(source.linkedExpenseId))fail(unavailable);
  previous=billTarget(source.linkedExpenseId);
  if(source.linkedDebtId&&source.linkedDebtId!==previous.debtId)fail(unavailable);
  if(logical(source)?.billId!==previous.billId)fail(unavailable);
 }else previousImplicit=logical(source);
 const next=targetBillId===null?null:validId(targetBillId)?billTarget(targetBillId):fail(unavailable);
 if((previous?.billId??null)===(next?.billId??null))fail('Явная связь не изменилась.');
 const patch={linkedExpenseId:next?.billId??null,linkedDebtId:next?.debtId??null};
 const after={...source,linkedExpenseId:patch.linkedExpenseId??undefined,linkedDebtId:patch.linkedDebtId??undefined};
 const nextImplicit=next?null:logical(after);
 if(next&&logical(after)?.billId!==next.billId)fail(unavailable);
 return {sourceId:source.id,previous,next,previousImplicit,nextImplicit,patch};
}
