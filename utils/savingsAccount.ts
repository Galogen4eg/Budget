import type {SavingsAccountOpening,SavingsAccountScope,Transaction} from '../types.ts';
import {budgetTransactionDay,cents,money,isSavingsAccountTransfer} from './budgetFinancialMath.ts';

type Transfer = Pick<Transaction,'id'|'memberId'|'date'|'type'|'amount'|'savingsAccountScope'|'linkedGoalId'|'linkedExpenseId'|'linkedDebtId'|'externalSavingsConfirmed'>;
type Scope = {kind:'shared'}|{kind:'personal';memberId:string};
export type SavingsAccountProjection =
 | {status:'unset'|'notStarted'|'invalid';balance:null;reason:string}
 | {status:'ready'|'overdrawn';balance:number;deposited:number;withdrawn:number;count:number};

const validDay=(day:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&budgetTransactionDay(day)===day;
const exactMoney=(value:number)=>Number.isFinite(value)&&Number.isSafeInteger(cents(value))&&Math.abs(value*100-cents(value))<=0.000001;
const unavailable=(status:'unset'|'notStarted'|'invalid',reason:string):SavingsAccountProjection=>({status,balance:null,reason});

export function parseSavingsAccountOpening(raw:string,date:string):SavingsAccountOpening|null {
 const value=raw.trim().replace(/[\s\u00a0\u202f]/g,'').replace(',','.');
 if(!/^\d+(?:\.\d{1,2})?$/.test(value)||!validDay(date))return null;
 const amount=Number(value);
 return exactMoney(amount)&&amount>=0?{amount:money(cents(amount)),date}:null;
}

export function savingsAccountOpeningKey(scope:SavingsAccountScope):'savingsAccountOpening'|'personalSavingsAccountOpening' {
 return scope==='personal'?'personalSavingsAccountOpening':'savingsAccountOpening';
}
export function sameSavingsAccountOpening(a:SavingsAccountOpening|null|undefined,b:SavingsAccountOpening|null|undefined):boolean {
 return a==null?b==null:b!=null&&a.amount===b.amount&&a.date===b.date;
}
export function assertSavingsAccountOpening(value:SavingsAccountOpening,asOf:string):void {
 if(!value||typeof value.amount!=='number'||typeof value.date!=='string'||
    Object.keys(value).length!==2||!exactMoney(value.amount)||value.amount<0||
    !validDay(value.date)||!validDay(asOf)||value.date>asOf){
  throw new Error('Укажите неотрицательный остаток с точностью до копейки и дату не позже сегодняшней');
 }
}

/** Direction remains the persisted main-account cash-flow direction.
 * One record, two opposite account movements. Never link it to a legacy goal,
 * mandatory payment or debt, or treat a fuzzy bank text match as confirmation. */
export function validateSavingsAccountTransfer(row:Transfer):void {
 if(!isSavingsAccountTransfer(row)||!row.id||!row.memberId||!budgetTransactionDay(row.date)||
    !exactMoney(row.amount)||row.amount<=0||!['income','expense'].includes(row.type)||
    row.linkedGoalId||row.linkedExpenseId||row.linkedDebtId||row.externalSavingsConfirmed===true){
  throw new Error('Некорректный перевод между основным и накопительным счётом');
 }
}

/** Existing transfer identity is immutable; reviewed conversion needs its own migration. */
export function assertSavingsTransferWrite(previous:Transfer|null,next:Transfer):void {
 if(previous&&previous.savingsAccountScope!==next.savingsAccountScope)
  throw new Error('Нельзя изменить назначение существующего перевода без сверки');
 if(next.savingsAccountScope===undefined)return;
 validateSavingsAccountTransfer(next);
 if(previous&&previous.memberId!==next.memberId)throw new Error('Нельзя изменить владельца перевода');
}
export function assertSavingsTransferOpening(row:Transfer,opening:SavingsAccountOpening|null|undefined,asOf:string):void {
 validateSavingsAccountTransfer(row);
 if(!opening)throw new Error('Сначала укажите начальный остаток накопительного счёта');
 assertSavingsAccountOpening(opening,asOf);
 const day=budgetTransactionDay(row.date)!;
 if(day<opening.date||day>asOf)throw new Error('Дата перевода должна быть между датой начального остатка и сегодняшним днём');
}

/** Recompute from the authoritative ledger. No mutable running balance, no
 * accumulating deltas on retry/edit/delete, no historical guessing.
 * opening is the balance BEFORE operations of opening.date; asOf is inclusive.
 * Caller must provide complete authorized rows of the corresponding account. */
export function projectSavingsAccount(input:{
 opening:SavingsAccountOpening|null|undefined;
 transactions:readonly Transfer[];
 scope:Scope;
 asOf:string;
}):SavingsAccountProjection {
 const {opening,transactions,scope,asOf}=input;
 if(!validDay(asOf)||!['shared','personal'].includes(scope.kind)||
    (scope.kind==='personal'&&!scope.memberId))return unavailable('invalid','Не определены дата или владелец счёта');
 if(opening==null)return unavailable('unset','Укажите остаток накопительного счёта и дату');
 if(!validDay(opening.date)||!exactMoney(opening.amount)||opening.amount<0)return unavailable('invalid','Некорректный начальный остаток');
 if(opening.date>asOf)return unavailable('notStarted','Начальный остаток задан на будущую дату');
 let deposits=0,withdrawals=0,count=0;
 const seen=new Set<string>();
 for(const row of transactions){
  if(row.savingsAccountScope!==scope.kind||
     (scope.kind==='personal'&&row.memberId!==scope.memberId))continue;
  try{validateSavingsAccountTransfer(row);}catch{return unavailable('invalid','В истории есть некорректный перевод');}
  const day=budgetTransactionDay(row.date)!;
  if(day<opening.date||day>asOf)continue;
  if(seen.has(row.id))return unavailable('invalid','В истории обнаружен повтор ID перевода');
  seen.add(row.id);
  if(row.type==='expense')deposits+=cents(row.amount);else withdrawals+=cents(row.amount);
  if(!Number.isSafeInteger(deposits)||!Number.isSafeInteger(withdrawals))return unavailable('invalid','Сумма превышает допустимую точность');
  count++;
 }
 const balance=cents(opening.amount)+deposits-withdrawals;
 if(!Number.isSafeInteger(balance))return unavailable('invalid','Остаток превышает допустимую точность');
 // Do not hide a reconciliation discrepancy by clamping it to zero.
 return {status:balance<0?'overdrawn':'ready',balance:money(balance),deposited:money(deposits),withdrawn:money(withdrawals),count};
}
