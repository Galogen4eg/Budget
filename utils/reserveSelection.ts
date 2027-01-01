import {sumMoney} from './budgetFinancialMath.ts';
export type ReserveItem={expense:{id:string;amount:number};amountNeeded:number;isPaid:boolean;amountMismatch?:boolean;scheduleAmountUnknown?:boolean;restrictedLink?:boolean;noScheduledPayment?:boolean};
export function reserveSelection(items:readonly ReserveItem[],selected:ReadonlySet<string>){
 const payable=items.filter(item=>!item.isPaid&&!item.scheduleAmountUnknown&&!item.amountMismatch&&!item.restrictedLink&&!item.noScheduledPayment&&selected.has(item.expense.id));
 return {ids:payable.map(item=>item.expense.id),total:sumMoney(payable.map(item=>item.amountNeeded>0?item.amountNeeded:item.expense.amount))};
}
