import type { Transaction, MandatoryExpense } from '../types';
import { cents, money, ledgerBalance, ledgerBalanceAsOf, actualTransactionsThrough, mandatoryPaymentStates, allocatePaymentEvidence, budgetTransactionDay, budgetDailyLimit, sumMoney, isSavingsAccountTransfer, type PaymentDebtRef } from './budgetFinancialMath.ts';

type CategoryName={id:string;label:string};

export interface FamilyProjectionInput {
  /** Full shared family ledger, never the selected-member history subset. */
  transactions:readonly Transaction[];
  /** Only the selected calendar month, still across all family members. */
  monthTransactions:readonly Transaction[];
  bills:readonly MandatoryExpense[];
  debts?:readonly PaymentDebtRef[];
  categories:readonly CategoryName[];
  manuallyPaidIds:readonly string[];
  initialBalance:number;
  /** False if the user's actual opening anchor is absent/unconfirmed. */
  openingKnown?:boolean;
  initialBalanceDate?:string;
  enableSmartReserve?:boolean;
  savingsRate:number;
  manualReservedAmount?:number;
  goalSavedAmounts:readonly number[];
  /** Explicit local calendar cut-off for actual money and recorded payment status. */
  asOfDay?:string;
  /** Selected month, needed even when no transaction exists in that month. */
  monthKey?:string;
  dailyGuideDays?:number;
  /** Calculate status using the authoritative family obligations, then expose only displayed bills. */
  paymentContext?:{bills:readonly MandatoryExpense[];transactions:readonly Transaction[];manuallyPaidIds:readonly string[]};
}

/**
 * One projection for the family, independent of the UI member filter.
 * A member filter may change visible transaction rows and their subtotal,
 * but must not invent a personal portion of shared opening funds or reserves.
 */
function projectFamilyFunds(input:FamilyProjectionInput){
  const source=input.paymentContext;
  const monthRows=input.asOfDay?actualTransactionsThrough(input.monthTransactions,input.asOfDay):input.monthTransactions;
  const paymentRows=source?(input.asOfDay?actualTransactionsThrough(source.transactions,input.asOfDay):source.transactions):monthRows;
  const visibleIds=new Set(input.bills.map(bill=>bill.id));
  const monthStates=mandatoryPaymentStates(
    source?.bills??input.bills,paymentRows,source?.manuallyPaidIds??input.manuallyPaidIds,input.debts,input.asOfDay&&input.monthKey?{asOfDay:input.asOfDay,monthKey:input.monthKey}:undefined
  ).filter(state=>visibleIds.has(state.id));
  const mandatoryReserve=input.enableSmartReserve!==false
    ? sumMoney(monthStates.map(x=>x.amountNeeded)) : 0;
  const categoryLabels=new Map(input.categories.map(x=>[x.id,x.label.toLocaleLowerCase('ru-RU')]));
  const monthlySalary=sumMoney(monthRows.filter(tx=>{
    const label=categoryLabels.get(tx.category)||'';
    return tx.type==='income'&&!isSavingsAccountTransfer(tx)
      && (tx.category==='salary'||label.includes('зарплата')||label.includes('salary'));
  }).map(tx=>tx.amount));
  // The monthly savings rate is a target, not a second debit of money already transferred.
  const savingsTarget=Math.max(0,cents(monthlySalary*((input.savingsRate||0)/100)));
  const netTransferred=monthRows.reduce((total,tx)=>{
    const confirmed=isSavingsAccountTransfer(tx)||Boolean(tx.linkedGoalId)||tx.externalSavingsConfirmed===true
      ||tx.category==='savings'||tx.category==='transfer_savings';
    if(!confirmed||!Number.isFinite(tx.amount)||tx.amount<=0)return total;
    return total+(tx.type==='expense'?cents(tx.amount):tx.type==='income'?-cents(tx.amount):0);
  },0);
  const savingsReserve=money(Math.max(0,savingsTarget-Math.max(0,netTransferred)));
  const manualReserve=typeof input.manualReservedAmount==='number'
    ? input.manualReservedAmount : sumMoney(input.goalSavedAmounts);
  const reservedAmount=sumMoney([mandatoryReserve,savingsReserve,manualReserve]);
  const actualLedger=input.openingKnown===false?null:input.asOfDay?ledgerBalanceAsOf(input.transactions,input.initialBalance,input.initialBalanceDate,input.asOfDay):ledgerBalance(input.transactions,input.initialBalance,input.initialBalanceDate);
  // Numeric compatibility for existing presentation math. The explicit known
  // flag is mandatory for presentation of today's cash or guidance.
  const ledger=actualLedger??0;
  const availableBalance=Math.max(0,sumMoney([ledger,-reservedAmount]));

  return {monthlyPaymentStates:monthStates,monthlySalary,mandatoryReserve,
    savingsReserve,manualReserve,reservedAmount,ledger,actualLedger,ledgerKnown:actualLedger!==null,availableBalance,actualAvailableBalance:actualLedger===null?null:availableBalance};
}

export type DailyBudgetGuide={
 morningCash:number|null;morningReserve:number|null;morningAvailable:number|null;
 allowance:number|null;actualSpent:number;reserveBackedSpent:number;outsideReserveSpent:number;
 remaining:number|null;overage:number|null;
};
/** Reconstruct the start-of-day ledger and obligations using the currently
 * configured plan (manual marks/closed debts carry no historical timestamp).
 * Current-day earnings change factual cash only, not the morning guide.
 * A bill can cover at most the amount reserved for it before today's rows. */
export function calculateDailyBudgetGuide(input:FamilyProjectionInput):DailyBudgetGuide|null {
 const day=input.asOfDay,month=input.monthKey,days=input.dailyGuideDays;
 if(!day||budgetTransactionDay(day)!==day||month!==day.slice(0,7)||typeof days!=='number'||!Number.isFinite(days)||days<=0)return null;
 const previous=new Date(day+'T00:00:00Z');previous.setUTCDate(previous.getUTCDate()-1);
 const yesterday=previous.toISOString().slice(0,10);
 const morning=projectFamilyFunds({...input,asOfDay:yesterday});
 const anchor=input.initialBalanceDate?budgetTransactionDay(input.initialBalanceDate):undefined;
 const morningCash=input.openingKnown===false?null:anchor===day&&Number.isFinite(input.initialBalance)?money(cents(input.initialBalance)):morning.actualLedger;
 const todayRows=input.transactions.filter(tx=>budgetTransactionDay(tx.date)===day&&tx.type==='expense'&&!isSavingsAccountTransfer(tx)&&Number.isFinite(tx.amount)&&tx.amount>0);
 const actualSpent=sumMoney(todayRows.map(tx=>tx.amount));
 const visibleTodayIds=new Set(todayRows.map(tx=>tx.id));
 let coveredCents=0;
 if(input.enableSmartReserve!==false){
  const source=input.paymentContext;
  const evidence=allocatePaymentEvidence({bills:source?.bills??input.bills,debts:input.debts,transactions:actualTransactionsThrough(source?.transactions??input.monthTransactions,day)});
  for(const state of morning.monthlyPaymentStates){
   const rows=evidence.byBill.get(state.id)?.rows??[];
   // Only the displayed ledger's own outgoing money can consume its own
   // daily guide; hidden/other-member payment amounts are not exposed.
   const todayPaid=rows.reduce((total,row)=>total+(visibleTodayIds.has(row.id)&&budgetTransactionDay(row.date)===day?cents(row.amount):0),0);
   coveredCents+=Math.min(Math.max(0,cents(state.amountNeeded)),todayPaid);
  }
 }
 const reserveBackedSpent=money(Math.min(cents(actualSpent),coveredCents));
 const outsideReserveSpent=money(Math.max(0,cents(actualSpent)-cents(reserveBackedSpent)));
 const allowance=morningCash===null?null:budgetDailyLimit(morningCash,morning.reservedAmount,days);
 return {morningCash,morningReserve:morningCash===null?null:morning.reservedAmount,
  morningAvailable:morningCash===null?null:money(Math.max(0,cents(morningCash)-cents(morning.reservedAmount))),allowance,
  actualSpent,reserveBackedSpent,outsideReserveSpent,remaining:allowance===null?null:money(Math.max(0,cents(allowance)-cents(outsideReserveSpent))),
  overage:allowance===null?null:money(Math.max(0,cents(outsideReserveSpent)-cents(allowance)))};
}
export function calculateFamilyBudgetProjection(input:FamilyProjectionInput){
 return {...projectFamilyFunds(input),dailyGuide:calculateDailyBudgetGuide(input)};
}
