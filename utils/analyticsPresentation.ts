import {cents,money,parseBudgetTransactionDate,isSavingsAccountTransfer} from './budgetFinancialMath.ts';
import {resolveBudgetCategoryRoot} from './budgetCategoryBreakdown.ts';
/** Bars reflect the actual ratio; zero is never drawn as nonzero. */
export function chartBarPercent(value:number,max:number):number {
 if(!Number.isFinite(value)||!Number.isFinite(max)||max<=0||value<=0)return 0;
 return Math.min(100,value/max*100);
}

export type AnalyticsGranularity='daily'|'weekly';
export type AnalyticsSeriesFilter='all'|'expense'|'income';

/** Keep meaningful nonzero shares without implying false precision or full ownership. */
export function formatAnalyticsShare(value:number):string {
 const share=Number.isFinite(value)?Math.max(0,Math.min(100,value)):0;
 if(share>0&&share<0.1)return '<0,1%';
 if(share<100&&share>99.9)return '>99,9%';
 return new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(share)+'%';
}

/** Reserve 24 CSS px per day plus axis space, without dropping any data. */
export function analyticsDailyPlotMinWidth(mobile:boolean,grouping:AnalyticsGranularity,points:number):number {
 return mobile&&grouping==='daily'&&points>7?72+24*points:0;
}
export interface AnalyticsPoint{id:string;label:string;dayNum?:number;expense:number;income:number}
type AnalyticsRow={date:string;type:string;amount:number;savingsAccountScope?:unknown};
type PayeeRow={type:string;amount:number;category:string;payee?:string;note?:string;savingsAccountScope?:unknown};
type AnalyticsCategory={id:string;label:string;parentId?:string;color?:string};

/** Shared recipient identity for registry, summaries, charts and comparisons. */
export function analyticsPayeeName(row:{payee?:string;note?:string}):string {
 return row.payee?.trim()||row.note?.trim()||'Без получателя';
}

export function scopeAnalyticsPayee<T extends {payee?:string;note?:string}>(rows:readonly T[],payee:string|null):T[]{
 return rows.filter(row=>payee===null||analyticsPayeeName(row)===payee);
}

/** Include the whole local calendar day, regardless of time or DST. */
export function analyticsDateElapsed(date:Date,today:Date):boolean {
 return Number.isFinite(date.getTime())&&date.getTime()<new Date(today.getFullYear(),today.getMonth(),today.getDate()+1).getTime();
}
export function analyticsElapsedDays(period:Date,today:Date):number {
 const first=new Date(period.getFullYear(),period.getMonth(),1),current=new Date(today.getFullYear(),today.getMonth(),1);
 return first>current?0:first.getTime()===current.getTime()?today.getDate():new Date(period.getFullYear(),period.getMonth()+1,0).getDate();
}

/** Chart totals match consumption/income reports; internal savings transfers stay in the registry. The average uses elapsed days only. */
export function buildAnalyticsSeries(rows:readonly AnalyticsRow[],month:Date,grouping:AnalyticsGranularity,selectedDate?:Date|null,today=new Date()){
 const period=selectedDate||month;
 const year=period.getFullYear(),m=period.getMonth();
 const daysInMonth=new Date(year,m+1,0).getDate();
 const first=selectedDate?selectedDate.getDate():1,last=selectedDate?first:daysInMonth;
 const monthShort=period.toLocaleString('ru-RU',{month:'short'}).replace('.','');
 const step=grouping==='weekly'&&!selectedDate?7:1;
 const list:AnalyticsPoint[]=[];
 for(let day=first;day<=last;day+=step){
  const end=Math.min(last,day+step-1);
  list.push({id:String(day),label:day===end?`${day} ${monthShort}`:`${day}–${end} ${monthShort}`,...(day===end?{dayNum:day}:{}),expense:0,income:0});
 }
 let expense=0,income=0,elapsedExpense=0,hasFutureAmounts=false;
 for(const row of rows){
  if(isSavingsAccountTransfer(row)||(row.type!=='expense'&&row.type!=='income'))continue;
  const date=parseBudgetTransactionDate(row.date),day=date.getDate();
  if(date.getFullYear()!==year||date.getMonth()!==m||day<first||day>last)continue;
  const point=list[Math.floor((day-first)/step)];if(!point)continue;
  const amount=cents(row.amount);point[row.type]+=amount;
  if(row.type==='expense')expense+=amount;else income+=amount;
  if(analyticsDateElapsed(date,today)){if(row.type==='expense')elapsedExpense+=amount;}
  else if(amount!==0)hasFutureAmounts=true;
 }
 const days=selectedDate?(analyticsDateElapsed(selectedDate,today)?1:0):analyticsElapsedDays(period,today);
 return {list:list.map(p=>({...p,expense:money(p.expense),income:money(p.income)})),expense:money(expense),income:money(income),avgDaily:days>0?money(elapsedExpense/days):0,days,hasFutureAmounts};
}

/** Search filters rows, not financial denominators. */
export function buildPayeeAnalytics(rows:readonly PayeeRow[],categories:readonly AnalyticsCategory[],search=''){
 const byId=new Map(categories.map(c=>[c.id,c]));
 const groups=new Map<string,{catId:string;catName:string;catColor:string;total:number;payees:Map<string,{name:string;spent:number;txCount:number}>}>();
 let total=0;
 for(const row of rows){
  if(isSavingsAccountTransfer(row)||row.type!=='expense'||!Number.isFinite(row.amount)||row.amount<=0)continue;
  const amount=cents(row.amount);if(amount<=0)continue;
  const catId=resolveBudgetCategoryRoot(row.category,byId),cat=byId.get(catId);
  const group=groups.get(catId)||{catId,catName:cat?.label||'Без категории',catColor:cat?.color||'#858078',total:0,payees:new Map()};
  const name=analyticsPayeeName(row);
  const p=group.payees.get(name)||{name,spent:0,txCount:0};
  p.spent+=amount;p.txCount++;group.payees.set(name,p);
  group.total+=amount;total+=amount;groups.set(catId,group);
 }
 const query=search.trim().toLocaleLowerCase('ru-RU');
 return [...groups.values()].map(g=>({catId:g.catId,catName:g.catName,catColor:g.catColor,totalSpent:money(g.total),
  percentage:chartBarPercent(g.total,total),payeeCount:g.payees.size,
  payeesList:[...g.payees.values()].filter(p=>p.name.toLocaleLowerCase('ru-RU').includes(query))
   .sort((a,b)=>b.spent-a.spent||a.name.localeCompare(b.name,'ru-RU')).map(p=>({...p,spent:money(p.spent),percentage:chartBarPercent(p.spent,g.total)}))
 })).filter(g=>g.payeesList.length>0).sort((a,b)=>b.totalSpent-a.totalSpent);
}
