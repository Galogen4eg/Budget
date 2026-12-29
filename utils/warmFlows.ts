import type {Transaction,Category} from '../types.ts';
import {isSavingsAccountTransfer,monthlyMoneyTotals,parseBudgetTransactionDate,cents} from './budgetFinancialMath.ts';
import {buildBudgetCategoryBreakdown,resolveBudgetCategoryRoot} from './budgetCategoryBreakdown.ts';
import {overviewPeriodComparison} from './overviewPresentation.ts';
export function warmFinancialRows<T extends {savingsAccountScope?:unknown}>(rows:readonly T[]){return rows.filter(row=>!isSavingsAccountTransfer(row));}
export function warmTransferRows<T extends {savingsAccountScope?:unknown}>(rows:readonly T[]){return rows.filter(isSavingsAccountTransfer);}
export type WarmCategoryComparison={days:number;previousAmount:number;previousShare:number;delta:number|null;currentComparable:number};
export function warmCategoryComparisons(rows:readonly Transaction[],categories:readonly Category[],month:Date,now:Date,selectedDate?:Date|null):Record<string,WarmCategoryComparison>{
 if(selectedDate)return {};
 const first=new Date(month.getFullYear(),month.getMonth(),1),current=new Date(now.getFullYear(),now.getMonth(),1);
 if(first>current)return {};
 const prev=new Date(first.getFullYear(),first.getMonth()-1,1);
 const length=(date:Date)=>new Date(date.getFullYear(),date.getMonth()+1,0).getDate();
 const days=Math.min(first.getTime()===current.getTime()?now.getDate():length(first),length(first),length(prev));
 const financial=warmFinancialRows(rows);
 const period=(date:Date)=>financial.filter(t=>{const d=parseBudgetTransactionDate(t.date);return Number.isFinite(d.getTime())&&d.getFullYear()===date.getFullYear()&&d.getMonth()===date.getMonth()&&d.getDate()<=days;});
 const before=buildBudgetCategoryBreakdown(period(prev),categories),after=buildBudgetCategoryBreakdown(period(first),categories);
 const total=monthlyMoneyTotals(period(prev)).expense,byId=new Map(categories.map(c=>[c.id,c]));
 const fullCurrent=buildBudgetCategoryBreakdown(financial.filter(t=>{const d=parseBudgetTransactionDate(t.date);return d.getFullYear()===first.getFullYear()&&d.getMonth()===first.getMonth();}),categories);
 const ids=new Set([...before,...after,...fullCurrent].map(g=>g.id));
 return Object.fromEntries([...ids].map(id=>{
 const b=before.find(g=>g.id===id)?.sum??0,a=after.find(g=>g.id===id)?.sum??0;
 const comp=overviewPeriodComparison(financial.filter(t=>resolveBudgetCategoryRoot(t.category,byId)===id),month,now);
 return [id,{days,previousAmount:b,previousShare:total>0?Math.min(100,cents(b)/cents(total)*100):0,delta:comp?.percent??null,currentComparable:a}];
 }));
}
export function warmCategoryDelta(percent:number|null){
 if(percent===null||!Number.isFinite(percent))return 'Нет базы';
 if(percent!==0&&Math.abs(percent)<.05)return percent>0?'Рост <0,1%':'Снижение <0,1%';
 return (percent>0?'+':'')+percent.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%';
}
