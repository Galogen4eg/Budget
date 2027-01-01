import {cents,money,parseBudgetTransactionDate} from './budgetFinancialMath.ts';
import {isSavingsTransfer} from './savingsSync.ts';
import type {Transaction} from '../types.ts';

export type SolisTrendPoint={label:string;amount:number};
/** Display only: fixed observed 14-day window and same exclusions as the
 * existing salary forecast in current month. An archived month ends at its
 * real last day; a future month has no history. No extrapolated records. */
export function solisEligibleExpenses(transactions:readonly Transaction[],end:Date,paymentIds:ReadonlySet<string>=new Set()):Transaction[]{
 const day=new Date(end.getFullYear(),end.getMonth(),end.getDate()),start=new Date(day);start.setDate(start.getDate()-13);
 return transactions.filter(tx=>{if(tx.type!=='expense'||paymentIds.has(tx.id)||isSavingsTransfer(tx)||tx.linkedExpenseId||tx.linkedDebtId||tx.projectId||!Number.isFinite(tx.amount)||tx.amount<=0)return false;const d=parseBudgetTransactionDate(tx.date);if(!Number.isFinite(d.getTime()))return false;const local=new Date(d.getFullYear(),d.getMonth(),d.getDate());return local>=start&&local<=day;});
}
export function solisObservedTrend(transactions:readonly Transaction[],month:Date,now:Date,paymentIds:ReadonlySet<string>=new Set()):SolisTrendPoint[]{
 const current=new Date(now.getFullYear(),now.getMonth(),now.getDate());
 const selected=new Date(month.getFullYear(),month.getMonth(),1),thisMonth=new Date(now.getFullYear(),now.getMonth(),1);
 if(selected>thisMonth)return [];
 const end=selected.getTime()===thisMonth.getTime()?current:new Date(month.getFullYear(),month.getMonth()+1,0);
 const start=new Date(end);start.setDate(start.getDate()-13);
 // The current period is a rolling 14-day factual history, including the
 // previous calendar month if needed. Historical periods never reach today.
 const amounts=new Map<string,number>();
 const dayKey=(d:Date)=>`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
 for(const tx of solisEligibleExpenses(transactions,end,paymentIds)){const local=parseBudgetTransactionDate(tx.date),key=dayKey(local);amounts.set(key,(amounts.get(key)||0)+Math.max(0,cents(tx.amount)));}
 return Array.from({length:14},(_,i)=>{const d=new Date(start);d.setDate(start.getDate()+i);return {label:d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'}),amount:money(amounts.get(dayKey(d))||0)};});
}
/** Reference's weighted three-day smooth of observations (no invented floor). */
export function solisWeightedTrend(points:readonly SolisTrendPoint[]):number[]{
 return points.map((p,i)=>(10*points[Math.max(0,i-1)].amount+14*p.amount+10*points[Math.min(points.length-1,i+1)].amount)/34);
}
