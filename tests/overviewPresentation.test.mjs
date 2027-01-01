import test from 'node:test';
import assert from 'node:assert/strict';
import { overviewCategoryShare, overviewChartGuide, overviewChartRepeatsMonthTotal } from '../utils/overviewPresentation.ts';
test('category bars retain exact fractions and do not claim tiny expenses are zero',()=>{
 assert.deepEqual(overviewCategoryShare(0,100),{percent:0,label:'0%'});
 assert.deepEqual(overviewCategoryShare(.01,100),{percent:.01,label:'<1%'});
 const fractional=overviewCategoryShare(2.49,100);
 assert.ok(Math.abs(fractional.percent-2.49)<1e-10);
 assert.equal(fractional.label,'2,5%');
 assert.equal(overviewCategoryShare(99.99,100).label,'>99%');
 assert.deepEqual(overviewCategoryShare(100,100),{percent:100,label:'100%'});
 assert.deepEqual(overviewCategoryShare(1,0),{percent:0,label:'0%'});
});
test('a configured zero monthly budget is not replaced by an invented monthly plan',()=>{
 assert.equal(overviewChartGuide('month',0,2594.48,true).value,0);
 assert.equal(overviewChartGuide('month',null,2594.48,true).value,0);
 assert.equal(overviewChartGuide('month',100000,2594.48,true).value,100000);
 assert.equal(overviewChartGuide('month',100000,2594.48,false).value,0);
 assert.deepEqual(overviewChartGuide('day',100000,2594.48,true),{value:2594.48,label:'Ориентир на день'});
 assert.equal(overviewChartGuide('week',100000,2594.48,false).value,0);
});

import { overviewMonthResult, overviewRemainingToday, overviewPeriodComparison, overviewAttention, overviewWidgetOrder, moveOverviewWidget, overviewHistoryGroups, overviewEventMembers, overviewNewOperationDate, overviewUpcomingWeek, overviewDailyStatusText } from '../utils/overviewPresentation.ts';
test('exact overview result and remaining guide preserve kopecks, negative and unknown values',()=>{
 assert.equal(overviewMonthResult(100.01,100.02),-.01);
 assert.equal(overviewRemainingToday(100.01,99.99,true),.02);
 assert.equal(overviewRemainingToday(100,120,true),0);
 assert.equal(overviewRemainingToday(0,0,false),null);
});
test('compare like-for-like calendar days across month/year boundaries and never divide by zero',()=>{
 const rows=[{type:'expense',date:'2025-12-01T12:00:00',amount:10.01},{type:'expense',date:'2025-12-02T12:00:00',amount:999},{type:'expense',date:'2026-01-01T12:00:00',amount:20.02},{type:'expense',date:'2026-01-02T12:00:00',amount:999}];
 assert.deepEqual(overviewPeriodComparison(rows,new Date(2026,0,1),new Date(2026,0,1,18)),{current:20.02,previous:10.01,percent:100,days:1});
 assert.equal(overviewPeriodComparison(rows,new Date(2026,1,1),new Date(2026,0,1)),null);
 assert.equal(overviewPeriodComparison([],new Date(2026,0,1),new Date(2026,0,1)),null);
});
test('attention shows only unpaid relevant obligations, missing categories and genuine overages',()=>{
 const now=new Date(2026,1,27,12);
 const bills=[{id:'a',name:'Связь',day:31,amountNeeded:10.01,isPaid:false},{id:'b',name:'Оплачен',day:27,amountNeeded:0,isPaid:true},{id:'c',name:'Просрочен',day:1,amountNeeded:1,isPaid:false}];
 const rows=[{id:'t',category:'missing',type:'expense',amount:1,date:'2026-02-27'},{id:'known',category:'food',type:'expense',amount:1,date:'2026-02-27'}];
 const result=overviewAttention(bills,rows,['food'],now,1);
 assert.deepEqual(result.payments.map(x=>[x.id,x.days]),[['c',-26],['a',1]]);
 assert.deepEqual(result.missingIds,['t']);assert.equal(result.overage,1);
 assert.deepEqual(overviewAttention([],[],[],now,0),{payments:[],missingIds:[],overage:0});
});
test('widget preferences normalize malformed ranks, retain all defaults and support accessible moves',()=>{
 const defaults=['recent_transactions','category_analysis','month_chart','shopping','week_events'];
 assert.deepEqual(overviewWidgetOrder([]),defaults);
 const legacy=['recent_transactions','month_chart','category_analysis','shopping','week_events'];
 assert.deepEqual(overviewWidgetOrder(legacy.map((id,overviewOrder)=>({id,overviewOrder}))),legacy);
 const moved=moveOverviewWidget([], 'shopping',-1);
 assert.deepEqual(overviewWidgetOrder(moved),['recent_transactions','category_analysis','shopping','month_chart','week_events']);
 assert.equal(new Set(overviewWidgetOrder([{id:'unknown',overviewOrder:-100},{id:'shopping',overviewOrder:0},{id:'shopping',overviewOrder:0}])).size,5);
 assert.deepEqual(overviewWidgetOrder(moveOverviewWidget(moved,'recent_transactions',-1)),overviewWidgetOrder(moved));
});
test('history groups real dates without changing operation order or dropping a record',()=>{
 const rows=[{id:'a',date:'2026-01-01T18:00:00'},{id:'b',date:'2026-01-01T12:00:00'},{id:'c',date:'2025-12-31T12:00:00'}];
 assert.deepEqual(overviewHistoryGroups(rows).map(g=>g.rows.map(r=>r.id)),[['a','b'],['c']]);
});

test('event participants represent every assigned member and never turn unresolved IDs into the whole family',()=>{
 const members=[{id:'a',name:'Анна'},{id:'b',name:'Борис'}];
 assert.equal(overviewEventMembers(undefined,members),'Вся семья');
 assert.equal(overviewEventMembers([],members),'Вся семья');
 assert.equal(overviewEventMembers(['a','b','a'],members),'Анна, Борис');
 assert.equal(overviewEventMembers(['a','missing'],members),'Анна, Неизвестный участник');
 assert.equal(overviewEventMembers(['missing'],members),'Неизвестный участник');
});

test('empty-month operation uses local first day in another month and retains today in the current month',()=>{
 const now=new Date(2026,11,26,17);
 assert.equal(overviewNewOperationDate(new Date(2026,11,1),now),null);
 for(const [year,month] of [[2026,1],[2026,10],[2027,0]]){
  const date=overviewNewOperationDate(new Date(year,month,17),now);
  assert.deepEqual([date.getFullYear(),date.getMonth(),date.getDate()],[year,month,1]);
 }
});
test('upcoming week has independent local dates, correct Sunday and year rollover',()=>{
 assert.deepEqual(overviewUpcomingWeek(new Date(2026,11,1,16)),{start:'2026-12-01',end:'2026-12-06',label:'1–6 декабря 2026'});
 assert.deepEqual(overviewUpcomingWeek(new Date(2026,11,6,16)),{start:'2026-12-06',end:'2026-12-06',label:'6 декабря 2026'});
 assert.deepEqual(overviewUpcomingWeek(new Date(2026,11,28,16)),{start:'2026-12-28',end:'2027-01-03',label:'28 декабря 2026 — 3 января 2027'});
});
test('daily live status distinguishes remaining and excess amounts without announcing private or unavailable values',()=>{
 assert.equal(overviewDailyStatusText(false,true,100,false,0,10.01),'Осталось 10,01 ₽');
 assert.equal(overviewDailyStatusText(false,true,100,false,0,0),'Осталось 0 ₽');
 assert.equal(overviewDailyStatusText(false,true,100,true,.01,0),'Превышение: 0,01 ₽');
 assert.equal(overviewDailyStatusText(true,true,100,true,500,0),'');
 assert.equal(overviewDailyStatusText(false,false,100,true,500,0),'');
 assert.equal(overviewDailyStatusText(false,true,0,false,0,0),'');
});

import {overviewWeekWindow,overviewVisibleChartPoints,overviewHistoryDetail} from '../utils/overviewPresentation.ts';
const d=(y,m,day)=>new Date(y,m,day,12);
const dateKey=d=>d?`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`:null;
test('current week and bounded week navigation across year boundary',()=>{
 const month=d(2026,11,1),now=d(2026,11,7);
 const current=overviewWeekWindow(month,now,null);
 assert.equal(dateKey(current.start),'2026-12-7');
 assert.equal(dateKey(current.previous),'2026-11-30');
 assert.equal(dateKey(current.next),'2026-12-14');
 const first=overviewWeekWindow(month,now,current.previous);
 assert.equal(first.previous,null);
 assert.equal(dateKey(first.start),'2026-11-30');
 const last=overviewWeekWindow(month,now,d(2026,11,28));
 assert.equal(last.next,null);
 assert.equal(dateKey(last.end),'2027-1-3');
 assert.equal(dateKey(overviewWeekWindow(d(2027,0,1),now,last.start).start),'2026-12-28');
});
test('archive defaults to first intersecting week; stale selection rejected',()=>{
 assert.equal(dateKey(overviewWeekWindow(d(2026,10,1),d(2026,11,7),d(2026,11,7)).start),'2026-10-26');
 assert.equal(dateKey(overviewWeekWindow(d(2026,10,1),d(2026,11,7),d(2026,10,12)).start),'2026-11-9');
});
test('only trailing empty future points are hidden; future money and elapsed zeros retained',()=>{
 const points=[{amount:0,isFuture:false},{amount:100.01,isFuture:false},{amount:0,isFuture:true},{amount:5.02,futureAmount:5.02,isFuture:true},{amount:0,isFuture:true}];
 const filtered=overviewVisibleChartPoints(points,'day');
 assert.deepEqual(filtered,points.slice(0,4));
 assert.equal(overviewVisibleChartPoints(points,'week').length,5);
 assert.deepEqual(overviewVisibleChartPoints([{amount:0,isFuture:true}],'month'),[]);
 assert.deepEqual(overviewVisibleChartPoints([{amount:0,isFuture:false},{amount:0,isFuture:true}],'day'),[{amount:0,isFuture:false}]);
 assert.equal(filtered.reduce((s,p)=>s+Math.round(p.amount*100),0),10503);
});
test('history removes exact normalized duplicate category without discarding member or distinct metadata',()=>{
 assert.equal(overviewHistoryDetail(' Магнит ','магнит'), '');
 assert.equal(overviewHistoryDetail('Магнит','магнит','Анна'),'Анна');
 assert.equal(overviewHistoryDetail('Магнит','Продукты','Анна'),'Продукты · Анна');
 assert.equal(overviewHistoryDetail('Покупки к ужину','Продукты'),'Продукты');
});


test('compact chart hides only an exact duplicate monthly total, not a distinct period or table',()=>{
 assert.equal(overviewChartRepeatsMonthTotal('day',67996.88,67996.88,false,false),true);
 assert.equal(overviewChartRepeatsMonthTotal('day',67996.87,67996.88,false,false),false);
 assert.equal(overviewChartRepeatsMonthTotal('week',10,10,false,false),false);
 assert.equal(overviewChartRepeatsMonthTotal('month',10,10,false,false),false);
 assert.equal(overviewChartRepeatsMonthTotal('day',10,10,true,false),false);
 assert.equal(overviewChartRepeatsMonthTotal('day',10,10,false,true),false);
 assert.equal(overviewChartRepeatsMonthTotal('day',10,undefined,false,false),false);
 assert.equal(overviewChartRepeatsMonthTotal('day',NaN,NaN,false,false),false);
});
