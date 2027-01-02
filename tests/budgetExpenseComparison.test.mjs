import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetExpenseComparison,buildMonthlyBudgetReport} from '../utils/budgetMonthlyReport.ts';
import {overviewPeriodComparison,formatPeriodComparisonPercent} from '../utils/overviewPresentation.ts';
const row=(id,date,amount,extra={})=>({id,date,amount,type:'expense',category:'food',...extra});
const month=(y,m)=>new Date(y,m-1,1,12);
test('current exact equal elapsed days: 100 vs 100 instead of apparent reduction against full prior 3100; report totals stay independent',()=>{
 const rows=[row('current','2027-01-01',100),row('previous-first','2026-12-01',100),row('previous-later','2026-12-31',3000),row('future','2027-01-02',999),row('savings','2027-01-01',800,{savingsAccountScope:'shared'}),row('salary','2027-01-01',50,{type:'income'})];
 const original=JSON.stringify(rows),actual=rows.filter(x=>x.id!=='future');
 const expected={kind:'elapsed',days:1,current:100,previous:100,percent:0};
 assert.deepEqual(budgetExpenseComparison(rows,month(2027,1),'2027-01-01'),expected);
 assert.deepEqual(overviewPeriodComparison(actual,month(2027,1),new Date(2027,0,1,12)),{current:100,previous:100,percent:0,days:1});
 const report=buildMonthlyBudgetReport(actual,[{id:'food',label:'Продукты'}],{food:100},month(2027,1));
 assert.equal(report.expense,100);assert.equal(report.income,50);assert.equal(report.previousMonthExpense,3100);
 assert.equal(JSON.stringify(rows),original);
});
test('future suppresses comparison; real current zero with positive prior is -100, prior zero has no percent',()=>{
 const rows=[row('prior','2026-12-01',10),row('future','2027-01-02',100)];
 assert.deepEqual(budgetExpenseComparison(rows,month(2027,2),'2027-01-01'),{kind:'future'});
 assert.deepEqual(budgetExpenseComparison(rows,month(2027,1),'2027-01-01'),{kind:'elapsed',days:1,current:0,previous:10,percent:-100});
 assert.deepEqual(budgetExpenseComparison([row('now','2027-01-01',10)],month(2027,1),'2027-01-01'),{kind:'elapsed',days:1,current:10,previous:0,percent:null});
 assert.deepEqual(budgetExpenseComparison([],month(2027,1),'2027-01-01'),{kind:'elapsed',days:1,current:0,previous:0,percent:null});
 assert.deepEqual(budgetExpenseComparison(rows,month(2027,1),'2027-02-31'),{kind:'unknown'});
});
test('archive compares full unequal-length months including their last day instead of truncating to overlap',()=>{
 const rows=[row('mar1','2024-03-01',100),row('mar31','2024-03-31',400),row('feb1','2024-02-01',100),row('feb29','2024-02-29',150),row('saved','2024-03-31',20,{savingsAccountScope:'personal'})];
 assert.deepEqual(budgetExpenseComparison(rows,month(2024,3),'2024-04-01'),{kind:'complete',current:500,previous:250,percent:100});
 assert.deepEqual(budgetExpenseComparison(rows,month(2024,3),'2024-03-31'),{kind:'elapsed',days:29,current:100,previous:250,percent:-60});
 const nonLeap=[row('feb28','2027-02-28',123.45),row('mar28','2027-03-28',123.45),row('mar31','2027-03-31',999)];
 assert.deepEqual(budgetExpenseComparison(nonLeap,month(2027,3),'2027-03-31'),{kind:'elapsed',days:28,current:123.45,previous:123.45,percent:0});
});
test('dates remain local-calendar aware incl offset timestamps and tiny actual changes not rounded to zero',()=>{
 const rows=[row('now','2027-01-01',100.01),row('prior','2026-12-01',100)];
 const r=budgetExpenseComparison(rows,month(2027,1),'2027-01-01');
 assert.equal(r.percent,.01);assert.equal(formatPeriodComparisonPercent(r.percent),'рост <0,1%');
 const local=new Date('2027-01-02T00:30:00+03:00'),key=local.getFullYear()+'-'+String(local.getMonth()+1).padStart(2,'0')+'-'+String(local.getDate()).padStart(2,'0');
 const r2=budgetExpenseComparison([row('offset','2027-01-02T00:30:00+03:00',20)],month(2027,1),'2027-01-01');
 assert.equal(r2.current,key==='2027-01-01'?20:0);
});
