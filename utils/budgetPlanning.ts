import { cents, money, sumMoney, parseBudgetTransactionDate, isSavingsAccountTransfer } from './budgetFinancialMath.ts';
import { isSavingsTransfer } from './savingsSync.ts';

type CategoryLike={id:string;label:string;parentId?:string};
type ExpenseLike={type:string;category:string;amount:number;date:string;id:string;note?:string;rawNote?:string;linkedGoalId?:string;linkedExpenseId?:string;linkedDebtId?:string;projectId?:string;savingsAccountScope?:'shared'|'personal'};

export type CategoryBudgetRow={
 categoryId:string;label:string;spent:number;limit:number;remaining:number;percentage:number;overLimit:boolean;
};

export function normalizeCategoryBudget(value:number):number|null{
 if(!Number.isFinite(value)||value<0.01||!Number.isSafeInteger(cents(value))||cents(value)<=0)return null;
 return money(cents(value));
}

/** Validate human-entered limits before writing; never silently round input. */
export function parseCategoryBudgetInput(raw:string):number|null{
 const normalized=raw.trim().replace(/[\s\u00a0]/g,'').replace(',','.');
 if(!/^\d+(?:\.\d{1,2})?$/.test(normalized))return null;
 const value=Number(normalized);
 if(!Number.isFinite(value)||value<=0||!Number.isSafeInteger(Math.round(value*100)))return null;
 return money(Math.round(value*100));
}

export function categoryBudgetIssues(categories:readonly CategoryLike[],limits:Readonly<Record<string,number>>){
 const byId=new Map(categories.map(c=>[c.id,c]));
 return Object.entries(limits).flatMap(([id,amount])=>{const category=byId.get(id);const issue=!category?'orphan':normalizeCategoryBudget(amount)===null?'invalid':null;return issue?[{id,label:category?.label??'Недоступная категория',issue}]:[];});
}

export function buildCategoryBudgetRows(
 transactions:readonly ExpenseLike[],
 categories:readonly CategoryLike[],
 limits:Readonly<Record<string,number>>
):CategoryBudgetRow[]{
 const result:CategoryBudgetRow[]=[];
 for(const category of categories){
   const limit=normalizeCategoryBudget(limits[category.id]);
   if(limit===null)continue;
   // A parent budget covers every descendant; avoid crediting an operation
   // twice inside the same budget.
   const included=new Set([category.id]);
   let changed=true;
   while(changed){
     changed=false;
     for(const child of categories){
       if(child.parentId&&included.has(child.parentId)&&!included.has(child.id)){
         included.add(child.id);
         changed=true;
       }
     }
   }
   const spent=sumMoney(transactions.filter(tx=>tx.type==='expense'&&!isSavingsAccountTransfer(tx)&&included.has(tx.category))
     .map(tx=>Math.abs(tx.amount)));
   const rest=money(Math.max(0,cents(limit)-cents(spent)));
   result.push({
     categoryId:category.id,label:category.label,spent,limit,remaining:rest,
     percentage:limit>0?Math.min(100,Math.round((spent/limit)*100)):0,
     overLimit:cents(spent)>cents(limit)
   });
 }
 return result;
}

export interface BudgetForecast {
 availableToday:number;
 averageDaily:number;
 projectedSpending:number|null;
 projectedFreeBalance:number|null;
 hasHistory:boolean;
 eligibleCount:number;
 observedDays:number;
}

/** Common actual ordinary-spend population used by both live forecasts and
 * the observed Overview trend. Explicit links alone are not payment evidence.
 * Only caller-supplied, uniquely allocated actual operations are excluded. */
export function ordinaryForecastExpenses<T extends ExpenseLike>(transactions:readonly T[],now:Date,paymentIds:ReadonlySet<string>=new Set()):T[]{
 const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
 const start=new Date(today);start.setDate(start.getDate()-13);
 const end=new Date(today);end.setDate(end.getDate()+1);
 return transactions.filter(tx=>{
  if(tx.type!=='expense'||paymentIds.has(tx.id)||isSavingsTransfer(tx)||tx.projectId||!Number.isFinite(tx.amount)||!Number.isSafeInteger(cents(tx.amount))||cents(tx.amount)<=0)return false;
  const date=parseBudgetTransactionDate(tx.date);
  return Number.isFinite(date.getTime())&&date>=start&&date<end;
 });
}

/**
 * Conservative guidance, not a promise: fixed fourteen actual calendar days,
 * no future salaries. The forecast balance is signed, unlike the current
 * spendable amount clamped to zero. A negative forecast means a shortage.
 */
export function forecastUntilSalary(input:{
 transactions:readonly ExpenseLike[];paymentIds?:ReadonlySet<string>;
 now:Date;daysRemaining:number;totalBalance:number;reservedAmount:number;
}):BudgetForecast{
 const {transactions,now,daysRemaining,totalBalance,reservedAmount,paymentIds}=input;
 const afterReserve=cents(totalBalance)-Math.max(0,cents(reservedAmount));
 const availableToday=money(Math.max(0,afterReserve));
 const costs=ordinaryForecastExpenses(transactions,now,paymentIds);
 const observedDays=14,eligibleCount=costs.length;
 if(!eligibleCount||!Number.isFinite(daysRemaining)||daysRemaining<=0){
  return {availableToday,averageDaily:0,projectedSpending:null,projectedFreeBalance:null,hasHistory:false,eligibleCount,observedDays};
 }
 const expenseCents=costs.reduce((acc,tx)=>acc+cents(tx.amount),0);
 const avgCents=Math.round(expenseCents/observedDays);
 const estimatedCents=avgCents*Math.ceil(daysRemaining);
 return {
  availableToday,averageDaily:money(avgCents),
  projectedSpending:money(estimatedCents),
  projectedFreeBalance:money(afterReserve-estimatedCents),
  hasHistory:true,eligibleCount,observedDays
 };
}

/** A single actual transaction is too weak a sample for either live estimate.
 * A real zero rounded daily pace from two positive observations remains valid. */
export function forecastHasSufficientHistory(forecast:BudgetForecast):boolean{
 return forecast.hasHistory&&forecast.eligibleCount>=2&&forecast.projectedFreeBalance!==null&&forecast.projectedSpending!==null;
}
