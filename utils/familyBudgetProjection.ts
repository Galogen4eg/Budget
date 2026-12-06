import type { Transaction, MandatoryExpense } from '../types';
import { cents, money, ledgerBalance, mandatoryPaymentStates, sumMoney, isSavingsAccountTransfer } from './budgetFinancialMath.ts';

type CategoryName={id:string;label:string};

export interface FamilyProjectionInput {
  /** Full shared family ledger, never the selected-member history subset. */
  transactions:readonly Transaction[];
  /** Only the selected calendar month, still across all family members. */
  monthTransactions:readonly Transaction[];
  bills:readonly MandatoryExpense[];
  categories:readonly CategoryName[];
  manuallyPaidIds:readonly string[];
  initialBalance:number;
  initialBalanceDate?:string;
  enableSmartReserve?:boolean;
  savingsRate:number;
  manualReservedAmount?:number;
  goalSavedAmounts:readonly number[];
  /** Calculate status using the authoritative family obligations, then expose only displayed bills. */
  paymentContext?:{bills:readonly MandatoryExpense[];transactions:readonly Transaction[];manuallyPaidIds:readonly string[]};
}

/**
 * One projection for the family, independent of the UI member filter.
 * A member filter may change visible transaction rows and their subtotal,
 * but must not invent a personal portion of shared opening funds or reserves.
 */
export function calculateFamilyBudgetProjection(input:FamilyProjectionInput){
  const source=input.paymentContext;
  const visibleIds=new Set(input.bills.map(bill=>bill.id));
  const monthStates=mandatoryPaymentStates(
    source?.bills??input.bills,source?.transactions??input.monthTransactions,source?.manuallyPaidIds??input.manuallyPaidIds
  ).filter(state=>visibleIds.has(state.id));
  const mandatoryReserve=input.enableSmartReserve!==false
    ? sumMoney(monthStates.map(x=>x.amountNeeded)) : 0;
  const categoryLabels=new Map(input.categories.map(x=>[x.id,x.label.toLocaleLowerCase('ru-RU')]));
  const monthlySalary=sumMoney(input.monthTransactions.filter(tx=>{
    const label=categoryLabels.get(tx.category)||'';
    return tx.type==='income'&&!isSavingsAccountTransfer(tx)
      && (tx.category==='salary'||label.includes('зарплата')||label.includes('salary'));
  }).map(tx=>tx.amount));
  // The monthly savings rate is a target, not a second debit of money already transferred.
  const savingsTarget=Math.max(0,cents(monthlySalary*((input.savingsRate||0)/100)));
  const netTransferred=input.monthTransactions.reduce((total,tx)=>{
    const confirmed=isSavingsAccountTransfer(tx)||Boolean(tx.linkedGoalId)||tx.externalSavingsConfirmed===true
      ||tx.category==='savings'||tx.category==='transfer_savings';
    if(!confirmed||!Number.isFinite(tx.amount)||tx.amount<=0)return total;
    return total+(tx.type==='expense'?cents(tx.amount):tx.type==='income'?-cents(tx.amount):0);
  },0);
  const savingsReserve=money(Math.max(0,savingsTarget-Math.max(0,netTransferred)));
  const manualReserve=typeof input.manualReservedAmount==='number'
    ? input.manualReservedAmount : sumMoney(input.goalSavedAmounts);
  const reservedAmount=sumMoney([mandatoryReserve,savingsReserve,manualReserve]);
  const ledger=ledgerBalance(input.transactions,input.initialBalance,input.initialBalanceDate);
  const availableBalance=Math.max(0,sumMoney([ledger,-reservedAmount]));

  return {monthlyPaymentStates:monthStates,monthlySalary,mandatoryReserve,
    savingsReserve,manualReserve,reservedAmount,ledger,availableBalance};
}
