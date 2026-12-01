import type { Debt } from '../types';
import { cents, money } from './budgetFinancialMath.ts';

type PaymentDebt = Pick<Debt,'totalAmount'|'currentBalance'|'paidThisMonth'|'manualPaymentAdjustment'>;
type PaymentChanges = Pick<Debt,'currentBalance'|'paidThisMonth'|'manualPaymentAdjustment'>;

/** Record the actual principal reduction, not the scheduled instalment.
 * Legacy or subsequently edited balances cannot be reversed by guessing. */
export function planDebtPaymentToggle(debt:PaymentDebt,isPaid:boolean,expectedAmount:number,month:string):{changes:PaymentChanges;balanceRestored:boolean}{
 const total=cents(debt.totalAmount), balance=cents(debt.currentBalance);
 if(![debt.totalAmount,debt.currentBalance].every(n=>Number.isFinite(n)&&n>=0)||![total,balance].every(Number.isSafeInteger)||balance>total||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Проверьте остаток задолженности.');
 const previous=debt.manualPaymentAdjustment;
 if(isPaid){
   const amount=previous?cents(previous.amount):0;
   const restored=Boolean(previous&&previous.month===month&&Number.isFinite(previous.amount)&&Number.isSafeInteger(amount)&&amount>0&&Number.isFinite(previous.balanceAfter)&&cents(previous.balanceAfter)===balance&&Number.isSafeInteger(balance+amount)&&balance+amount<=total);
   return {changes:{currentBalance:restored?money(balance+amount):money(balance),paidThisMonth:false,manualPaymentAdjustment:null},balanceRestored:restored};
 }
 if(previous?.month===month)throw new Error('Остаток уже уменьшен в этом месяце. Проверьте отметку платежа.');
 const payment=cents(expectedAmount);
 if(!Number.isFinite(expectedAmount)||!Number.isSafeInteger(payment)||payment<=0||balance<=0)throw new Error('Укажите положительный взнос и остаток задолженности.');
 const applied=Math.min(balance,payment), remaining=money(balance-applied);
 return {changes:{currentBalance:remaining,paidThisMonth:true,manualPaymentAdjustment:{month,amount:money(applied),balanceAfter:remaining}},balanceRestored:false};
}
