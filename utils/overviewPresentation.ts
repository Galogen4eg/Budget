import {clampPaymentDay} from './paymentDueCalendar.ts';
import { cents, money, parseBudgetTransactionDate, budgetTransactionDay, formatBudgetMoney, isSavingsAccountTransfer } from './budgetFinancialMath.ts';

/** Presentation only: keep the original proportion in the bar; never imply a nonzero expense is zero. */
export function overviewCategoryShare(amount:number,total:number):{percent:number;label:string}{
 const denominator=cents(total);
 const percent=denominator>0?Math.max(0,Math.min(100,cents(amount)/denominator*100)):0;
 return {percent,label:percent>0&&percent<1?'<1%':percent>99&&percent<100?'>99%':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(percent)+'%'};
}

/** A daily forecast is not a configured monthly spending limit. */
export function overviewChartGuide(scale:'day'|'week'|'month',monthly:number|null|undefined,daily:number,applicable:boolean):{value:number;label:string}{
 const candidate=scale==='month'?monthly??0:daily;
 const value=applicable&&Number.isFinite(candidate)&&candidate>0?money(cents(candidate)):0;
 return {value,label:scale==='month'?'Лимит на месяц':'Ориентир на день'};
}


/** An exact duplicate of the visible monthly expense total needs no second painted KPI.
 * Keep independent week/year, table, and future-operation totals visible. */
export function overviewChartRepeatsMonthTotal(scale:'day'|'week'|'month',chartTotal:number,monthTotal:number|undefined,showTable:boolean,hasFutureAmounts:boolean):boolean{
 return scale==='day'&&!showTable&&!hasFutureAmounts&&monthTotal!==undefined&&Number.isFinite(chartTotal)&&Number.isFinite(monthTotal)&&cents(chartTotal)===cents(monthTotal);
}
export function overviewMonthResult(income:number,expense:number){return money(cents(income)-cents(expense));}
export function overviewRemainingToday(guide:number,spent:number,known:boolean){return known?money(Math.max(0,cents(guide)-cents(spent))):null;}
type DateRow={date:string};
type ExpenseRow=DateRow&{type:string;amount:number;savingsAccountScope?:'shared'|'personal'};
function calendarKey(date:Date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');}
/** Default to today only when the selected month is the current month; otherwise use its first local day. */
export function overviewNewOperationDate(month:Date,now:Date):Date|null{
 if(month.getFullYear()===now.getFullYear()&&month.getMonth()===now.getMonth())return null;
 return new Date(month.getFullYear(),month.getMonth(),1,12);
}
/** The events widget follows the real week, independent of the budget month. */
export function overviewUpcomingWeek(now:Date){
 const sunday=new Date(now.getFullYear(),now.getMonth(),now.getDate()+(7-now.getDay())%7,12);
 const start=calendarKey(now),end=calendarKey(sunday);
 const full=(date:Date)=>date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}).replace(/\s+г\.?$/u,'');
 const label=start===end?full(now):now.getFullYear()===sunday.getFullYear()&&now.getMonth()===sunday.getMonth()
  ?now.getDate()+'–'+full(sunday):full(now)+' — '+full(sunday);
 return {start,end,label};
}
/** Presentation only: use the already calculated amounts, and never announce private values. */
export function overviewDailyStatusText(privacy:boolean,known:boolean,limit:number,over:boolean,delta:number,remaining:number|null):string{
 if(privacy||!known||!(limit>0)&&!over)return '';
 return (over?'Превышение: '+formatBudgetMoney(delta):'Осталось '+formatBudgetMoney(remaining??0))+' ₽';
}
/** Equal elapsed calendar windows, including exact zero or an unavailable comparison base. */
export function overviewPeriodComparisonAmounts(rows:readonly ExpenseRow[],month:Date,now:Date){
 const first=new Date(month.getFullYear(),month.getMonth(),1),currentMonth=new Date(now.getFullYear(),now.getMonth(),1);
 if(first>currentMonth)return null;
 const prev=new Date(first.getFullYear(),first.getMonth()-1,1);
 const length=(date:Date)=>new Date(date.getFullYear(),date.getMonth()+1,0).getDate();
 const days=Math.min(first.getTime()===currentMonth.getTime()?now.getDate():length(first),length(first),length(prev));
 const sum=(start:Date)=>{const a=calendarKey(start),b=calendarKey(new Date(start.getFullYear(),start.getMonth(),days));return rows.reduce((total,row)=>{const d=parseBudgetTransactionDate(row.date);if(row.type!=='expense'||isSavingsAccountTransfer(row)||!Number.isFinite(d.getTime()))return total;const key=calendarKey(d);return key>=a&&key<=b?total+cents(row.amount):total;},0);};
 const current=sum(first),previous=sum(prev);
 return {current:money(current),previous:money(previous),days};
}
export function overviewPeriodComparison(rows:readonly ExpenseRow[],month:Date,now:Date){
 const amounts=overviewPeriodComparisonAmounts(rows,month,now);
 if(!amounts||amounts.previous<=0)return null;
 return {current:amounts.current,previous:amounts.previous,percent:(cents(amounts.current)-cents(amounts.previous))/cents(amounts.previous)*100,days:amounts.days};
}
export function formatPeriodComparisonPercent(percent:number):string {
 return percent!==0&&Math.abs(percent)<0.05? `${percent>0?'рост':'снижение'} <0,1%` : `${percent>0?'+':''}${percent.toLocaleString('ru-RU',{maximumFractionDigits:1})}%`;
}
export function formatPeriodComparisonLabel(comparison:NonNullable<ReturnType<typeof overviewPeriodComparison>>):string {
 return `Расходы: ${formatPeriodComparisonPercent(comparison.percent)} · первые ${comparison.days} дн. каждого месяца`;
}
type AttentionBill={id:string;name:string;day:number;amountNeeded:number;isPaid:boolean};
type AttentionRow=ExpenseRow&{id:string;category:string};
export function overviewAttention(bills:readonly AttentionBill[],rows:readonly AttentionRow[],categoryIds:readonly string[],now:Date,overage:number){
 const last=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
 const payments=bills.filter(b=>!b.isPaid&&cents(b.amountNeeded)>0&&Number.isInteger(b.day)&&b.day>=1&&b.day<=31)
  .map(b=>({...b,days:clampPaymentDay(b.day,last)!-now.getDate()})).filter(b=>b.days<=3).sort((a,b)=>a.days-b.days||a.id.localeCompare(b.id));
 const known=new Set(categoryIds),today=calendarKey(now),first=today.slice(0,7)+'-01';
 const missingIds=rows.filter(t=>{if(isSavingsAccountTransfer(t))return false;const key=budgetTransactionDay(t.date);return key!==null&&key>=first&&key<=today&&(!t.category||!known.has(t.category)||t.category==='uncategorized');}).map(t=>t.id);
 return {payments,missingIds,overage:money(Math.max(0,cents(overage)))};
}

export const OVERVIEW_WIDGET_IDS=['recent_transactions','category_analysis','month_chart','shopping','week_events'] as const;
export type OverviewWidgetId=typeof OVERVIEW_WIDGET_IDS[number];
type WidgetRank={id:string;overviewOrder?:number};
export function overviewWidgetOrder(widgets:readonly WidgetRank[]|undefined):OverviewWidgetId[]{
 const ranks=new Map<string,number>();
 for(const w of widgets??[]){if(!ranks.has(w.id)&&Number.isInteger(w.overviewOrder)&&w.overviewOrder!>=0&&w.overviewOrder!<OVERVIEW_WIDGET_IDS.length)ranks.set(w.id,w.overviewOrder!);}
 return [...OVERVIEW_WIDGET_IDS].sort((a,b)=>(ranks.get(a)??OVERVIEW_WIDGET_IDS.indexOf(a))-(ranks.get(b)??OVERVIEW_WIDGET_IDS.indexOf(b))||OVERVIEW_WIDGET_IDS.indexOf(a)-OVERVIEW_WIDGET_IDS.indexOf(b));
}
export function moveOverviewWidget<T extends WidgetRank>(widgets:readonly T[],id:OverviewWidgetId,step:-1|1){
 const order=overviewWidgetOrder(widgets),index=order.indexOf(id),next=index+step;
 if(index<0||next<0||next>=order.length)return [...widgets];
 [order[index],order[next]]=[order[next],order[index]];
 const known=new Set<string>(order);
 return [...widgets.filter(w=>!known.has(w.id)),...order.map((key,overviewOrder)=>({
  id:key,isVisible:true,mobile:{colSpan:2,rowSpan:1},desktop:{colSpan:1,rowSpan:1},
  ...widgets.find(w=>w.id===key),overviewOrder
 }))];
}
/** Display every assigned member, including unresolved identities. */
export function overviewEventMembers(memberIds:readonly string[]|undefined,members:readonly {id:string;name:string}[]):string{
 if(!memberIds?.length)return 'Вся семья';
 const byId=new Map(members.map(member=>[member.id,member.name.trim()]));
 return [...new Set(memberIds)].map(id=>byId.get(id)||'Неизвестный участник').join(', ');
}
export function overviewHistoryGroups<T extends DateRow>(rows:readonly T[]){
 const groups:{key:string;rows:T[]}[]=[];
 for(const row of rows){const key=budgetTransactionDay(row.date)??'unknown';const last=groups[groups.length-1];if(last?.key===key)last.rows.push(row);else groups.push({key,rows:[row]});}
 return groups;
}

/** Read-only calendar navigation: weeks intersect the selected month, Monday–Sunday. */
export function overviewWeekWindow(month:Date,now:Date,preferred:Date|null){
 const monday=(d:Date)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()-(d.getDay()+6)%7,12);
 const shift=(d:Date,days:number)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+days,12);
 const first=monday(new Date(month.getFullYear(),month.getMonth(),1,12));
 const last=monday(new Date(month.getFullYear(),month.getMonth()+1,0,12));
 const current=month.getFullYear()===now.getFullYear()&&month.getMonth()===now.getMonth();
 const requested=preferred?monday(preferred):null;
 const start=requested&&requested>=first&&requested<=last?requested:current?monday(now):first;
 return {start,end:shift(start,6),previous:start>first?shift(start,-7):null,next:start<last?shift(start,7):null};
}
/** Remove only unused trailing future placeholders. Never hide a recorded amount. */
export function overviewVisibleChartPoints<T extends {amount:number;futureAmount?:number;isFuture?:boolean}>(points:T[],scale:'day'|'week'|'month'):T[]{
 if(scale==='week')return points;
 let end=points.length;
 while(end>0&&points[end-1].isFuture===true&&points[end-1].amount===0&&!points[end-1].futureAmount)end--;
 return end===points.length?points:points.slice(0,end);
}
/** Suppress redundant category text, preserving distinct categories and family attribution. */
export function overviewHistoryDetail(title:string,category:string,member?:string):string{
 const key=(value:string)=>value.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU');
 return [key(title)===key(category)?'':category,member].filter(Boolean).join(' · ');
}
