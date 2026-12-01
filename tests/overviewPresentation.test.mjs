import test from 'node:test';
import assert from 'node:assert/strict';
import { overviewCategoryShare, overviewChartGuide } from '../utils/overviewPresentation.ts';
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
 const defaults=['recent_transactions','month_chart','category_analysis','shopping','week_events'];
 assert.deepEqual(overviewWidgetOrder([]),defaults);
 const moved=moveOverviewWidget([], 'shopping',-1);
 assert.deepEqual(overviewWidgetOrder(moved),['recent_transactions','month_chart','shopping','category_analysis','week_events']);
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
