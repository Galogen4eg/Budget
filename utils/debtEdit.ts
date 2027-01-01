import {currentManualPaymentDay,isFuturePaymentMonth,removedFutureManualIds} from './manualPaymentPeriod.ts';
import type { AppSettings, Debt, MandatoryExpense } from '../types';
import {linkedPaymentAmountState} from './budgetFinancialMath.ts';

/** Parse the whole value, never accept a valid numeric prefix or silently round fractions. */
export function parseDebtAmount(raw: string): number {
  const value=raw.trim();
  if(!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(value))throw new Error('Введите корректную сумму (до двух знаков после запятой).');
  const [whole,fraction='']=value.replace(/[ \u00a0\u202f]/g,'').split(/[.,]/);
  const kopecks=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
  if(kopecks>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('Сумма превышает допустимый диапазон.');
  const integer=Number(kopecks), amount=integer/100;
  if(Math.round(amount*100)!==integer)throw new Error('Сумма не может быть сохранена с точностью до копейки.');
  return amount;
}
export function parseDebtAmounts(total:string,paid:string,monthly:string){
  const totalAmount=parseDebtAmount(total), paidAmount=parseDebtAmount(paid),monthlyPayment=parseDebtAmount(monthly);
  const balance=Math.round(totalAmount*100)-Math.round(paidAmount*100);
  if(balance<0)throw new Error('Выплачено больше общей суммы долга.');
  return {totalAmount,currentBalance:balance/100,monthlyPayment};
}
/** Derive reciprocal links from the latest saved obligations, not a stale form snapshot. */
export function planDebtExpenseLink(expenses:readonly MandatoryExpense[],debt:Pick<Debt,'id'|'name'|'monthlyPayment'|'dueDate'|'linkedExpenseId'>):MandatoryExpense[]{
  const selected=debt.linkedExpenseId||null;
  if(selected){
    const target=expenses.find(e=>e.id===selected);
    if(!target)throw new Error('Связанный обязательный платёж не найден.');
    if(target.linkedDebtId&&target.linkedDebtId!==debt.id)throw new Error('Платёж уже связан с другим долгом.');
    if(linkedPaymentAmountState(debt.monthlyPayment??0,debt.monthlyPayment).amountMismatch)throw new Error('Для связанного платежа укажите положительный месячный взнос с точностью до копейки.');
  }
  return expenses.map(expense=>{
    if(expense.id===selected){
      const day=Number(debt.dueDate?.match(/^\d{4}-\d{2}-(\d{2})$/)?.[1]);
      return {...expense,name:debt.name,title:debt.name,amount:debt.monthlyPayment!,day:day>=1&&day<=31?day:expense.day,expenseType:'debt',linkedDebtId:debt.id};
    }
    return expense.linkedDebtId===debt.id?{...expense,linkedDebtId:null}:expense;
  });
}


/** Keep payment evidence attached to its original obligation. Changing a
 * financial link is allowed only when it cannot transfer recorded history. */
export function assertDebtLinkHistorySafe(
 previous:readonly MandatoryExpense[],next:readonly MandatoryExpense[],
 history:Record<string,string[]>|undefined,
 transactions:readonly {linkedExpenseId?:string|null;linkedDebtId?:string|null}[]=[],
 nextHistory?:Record<string,string[]>
):void{
 const ids=new Set([...previous.map(e=>e.id),...next.map(e=>e.id)]);
 for(const id of ids){
   const old=previous.find(e=>e.id===id)?.linkedDebtId||null;
   const target=next.find(e=>e.id===id)?.linkedDebtId||null;
   if(old===target)continue;
   const recorded=Object.values(history??{}).some(entries=>entries.includes(id));
   const reassigningMarkedExisting=previous.some(e=>e.id===id)&&Object.values(nextHistory??{}).some(entries=>entries.includes(id));
   if(recorded||reassigningMarkedExisting)throw new Error('Платёж содержит историю оплаты. Сначала проверьте историю, прежде чем менять связь с долгом.');
   if(transactions.some(t=>t.linkedExpenseId===id||Boolean(t.linkedDebtId&&(t.linkedDebtId===old||t.linkedDebtId===target))))throw new Error('Платёж связан с операциями. Сначала проверьте связи операций.');
 }
}

/** Compare the saved state captured when the editor opened, not derived form fields.
 * A Firestore retry must not turn a stale form into an overwrite of newer data. */
export function assertDebtEditUnchanged(expected:Debt|null,actual:Debt,message='Долг изменился после открытия редактора. Закройте форму и откройте её заново.'):void{
 const snapshot=(debt:Debt)=>JSON.stringify([
  debt.id,debt.memberId,debt.name,debt.totalAmount,debt.currentBalance,
  debt.interestRate,debt.minPayment,debt.color,debt.strategy,debt.paymentDay,
  debt.monthlyPayment,debt.dueDate,debt.finalClosingDate,debt.paidThisMonth,
  debt.notifyBefore,debt.notifyIfOverdue,debt.channels,debt.linkedExpenseId,
  debt.manualPaymentAdjustment?.month,debt.manualPaymentAdjustment?.amount,
  debt.manualPaymentAdjustment?.balanceAfter
 ]);
 if(!expected||snapshot(expected)!==snapshot(actual))throw new Error(message);
}

export type MandatoryPaymentSnapshot=Pick<AppSettings,'mandatoryExpenses'|'manualPaidExpenses'>;
export type DebtPaymentWrite={id:string;changes:Partial<Debt>;expected:Debt};

/** Ignore object key order and omitted undefined fields, but never changes to amounts,
 * obligation membership or recorded marks. Empty month entries mean no marks. */
export function assertMandatoryPaymentUnchanged(expected:MandatoryPaymentSnapshot,expenses:readonly MandatoryExpense[],history:Record<string,string[]>|undefined):void{
 const canonical=(value:unknown):unknown=>{
  if(Array.isArray(value))return value.map(canonical);
  if(value!==null&&typeof value==='object'){
   const fields=value as Record<string,unknown>;
   return Object.fromEntries(Object.keys(fields).sort().filter(k=>fields[k]!==undefined).map(k=>[k,canonical(fields[k])]));
  }
  return value;
 };
 const marks=(value:Record<string,string[]>|undefined)=>Object.fromEntries(Object.entries(value??{}).filter(([,ids])=>ids.length>0).map(([month,ids])=>[month,[...ids].sort()]));
 const same=(a:unknown,b:unknown)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 if(!same(expected.mandatoryExpenses??[],expenses)||!same(marks(expected.manualPaidExpenses),marks(history)))throw new Error('Обязательные платежи изменились. Обновите данные и повторите действие.');
}
export function projectDebtHistoryLinks(expenses:readonly MandatoryExpense[],debt:Pick<Debt,'id'|'linkedExpenseId'>|null|undefined):MandatoryExpense[]{
 return expenses.map(e=>debt?.linkedExpenseId===e.id&&!e.linkedDebtId?{...e,linkedDebtId:debt.id}:e);
}

/** Legacy disagreement requires an affirmative repair, not incidental metadata save. */
export function assertLinkedAmountRepairConfirmed(expenses:readonly MandatoryExpense[],previous:Debt|null,next:Debt,confirmed:boolean){
 if(!previous)return;
 const candidates=expenses.filter(e=>e.id===previous.linkedExpenseId||e.linkedDebtId===previous.id);
 if(candidates.length!==1)return;
 const bill=candidates[0];
 if(next.linkedExpenseId!==bill.id)return;
 if(linkedPaymentAmountState(bill.amount,previous.monthlyPayment).amountMismatch&&!confirmed)
   throw new Error('Суммы платежа и взноса не совпадают. Подтвердите согласование суммы.');
}

/** Validate the affected pair before committing a new schedule or mark. An
 * unrelated pre-existing disagreement must not block changes elsewhere. */
export function assertLinkedAmountBundleSafe(previous:readonly MandatoryExpense[],next:readonly MandatoryExpense[],history:Record<string,string[]>|undefined,nextHistory:Record<string,string[]>|undefined,stored:Debt,changes:Partial<Debt>,asOfDay=currentManualPaymentDay()){
 const debt={...stored,...changes};
 const bill=next.find(b=>b.linkedDebtId===debt.id||b.id===debt.linkedExpenseId);
 if(!bill)return;
 const old=previous.find(b=>b.id===bill.id);
 const changedMarks=Object.entries(nextHistory??{}).filter(([month,ids])=>ids.includes(bill.id)!==(history?.[month]??[]).includes(bill.id));
 const markChanged=changedMarks.length>0;
 const principalChanged=debt.currentBalance!==stored.currentBalance||debt.paidThisMonth!==stored.paidThisMonth;
 const scheduleChanged=!old||old.amount!==bill.amount||old.linkedDebtId!==bill.linkedDebtId||debt.monthlyPayment!==stored.monthlyPayment||debt.linkedExpenseId!==stored.linkedExpenseId;
 if((markChanged||principalChanged||scheduleChanged)&&linkedPaymentAmountState(bill.amount,debt.monthlyPayment).amountMismatch){
   // A narrow repair: remove existing future marks only; no schedule, metadata,
   // debt adjustment or other write for this pair may be hidden in that undo.
   if(old&&markChanged&&!principalChanged&&!scheduleChanged&&Object.keys(changes).length===0&&changedMarks.every(([month,ids])=>isFuturePaymentMonth(month,asOfDay)&&!ids.includes(bill.id))){
    assertMandatoryPaymentUnchanged({mandatoryExpenses:[old]},[bill],undefined);
    return;
   }
   throw new Error('Суммы платежа и взноса не совпадают. Согласуйте их в разделе «Долги».');
 }
}

/** Removing a premature manual marker cannot change its bill or associated
 * debt. This invariant applies even to direct writes without a UI snapshot. */
export function assertFutureManualRemovalSafe(
 previous:readonly MandatoryExpense[],next:readonly MandatoryExpense[],
 history:Record<string,string[]>|undefined,patch:Record<string,string[]>|undefined,
 debts:ReadonlyArray<{stored:Debt;changes:Partial<Debt>}>,asOfDay:string,emptyMapReplaces=false
):void{
 const removed=removedFutureManualIds(history,patch,asOfDay,emptyMapReplaces);
 if(!removed.size)return;
 for(const id of removed){
  const before=previous.filter(b=>b.id===id),after=next.filter(b=>b.id===id);
  // A dangling marker with no corresponding bill may be cleaned, not used
  // to create or alter a new bill. Duplicate legacy identities fail closed.
  if(before.length>1||after.length>1||before.length!==after.length)throw new Error('Снимите будущую отметку отдельно от изменения платежа.');
  assertMandatoryPaymentUnchanged({mandatoryExpenses:before},after,undefined);
  for(const {stored,changes} of debts){
   if(Object.keys(changes).length&&(before.some(b=>b.linkedDebtId===stored.id)||stored.linkedExpenseId===id||changes.linkedExpenseId===id))throw new Error('Снимите будущую отметку отдельно от изменения долга.');
  }
 }
}
