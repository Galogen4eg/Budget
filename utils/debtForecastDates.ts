import {budgetTransactionDay} from './budgetFinancialMath.ts';
import {paymentDueDate,localPaymentMonth} from './paymentDueCalendar.ts';

/** Use a linked monthly bill's recurring day where authorized. Standalone
 * records keep their explicitly recorded anchor month; paymentDay retains
 * the intended day when an earlier short month clamped the stored date. */
export function resolveDebtDueDate(debt:{dueDate?:string;paymentDay?:number},monthKey:string,linkedBillDay?:number):string|undefined{
 if(linkedBillDay!==undefined)return paymentDueDate(monthKey,linkedBillDay);
 const recorded=debt.dueDate?budgetTransactionDay(debt.dueDate)??undefined:undefined;
 if(debt.paymentDay!==undefined)return paymentDueDate(recorded?.slice(0,7)??monthKey,debt.paymentDay);
 return recorded;
}

/** Calendar-only projection anchored to a recorded due date, not a bank schedule. */
export function forecastDebtDates(dueDate: string | undefined, now: Date, count=6,recurringDay?:number) {
  const local=dueDate?budgetTransactionDay(dueDate):null;
  if(!local||!Number.isFinite(now.getTime())||!Number.isSafeInteger(count)||count<=0||count>60)return [];
  const [year,month,day]=local.split('-').map(Number);
  const currentMonth=now.getFullYear()*12+now.getMonth();
  const firstMonth=Math.max(currentMonth,year*12+month-1);
  return Array.from({length:count},(_,i)=>{
    const index=firstMonth+i,target=new Date(Math.floor(index/12),index%12,1,12);
    const date=paymentDueDate(localPaymentMonth(target),recurringDay??day);
    return date?{date:new Date(date+'T12:00:00'),isCurrentMonth:index===currentMonth}:null;
  }).filter((row):row is {date:Date;isCurrentMonth:boolean}=>row!==null);
}
