import test from 'node:test';
import assert from 'node:assert/strict';
import * as math from '../utils/budgetFinancialMath.ts';

const expense=(date,amount)=>({date,type:'expense',amount});
// Run these same scenarios in multiple TZ environments; construct ISO timestamps
// from wall-clock times, so the expected accounting period never depends on UTC.
test('opening date includes local midnight expenses and excludes previous evening',()=>{
 const rows=[expense(new Date(2026,9,31,23,30).toISOString(),99.99),expense(new Date(2026,10,1,0,30).toISOString(),250.05)];
 assert.equal(math.ledgerBalance(rows,1000,'2026-11-01'),749.95);
});
test('local New Year boundary uses inclusive opening date and exact kopecks',()=>{
 const rows=[expense(new Date(2026,11,31,23,59).toISOString(),10.15),expense(new Date(2027,0,1,0,0).toISOString(),0.05),{date:new Date(2027,0,1,0,30).toISOString(),type:'income',amount:3.10}];
 assert.equal(math.ledgerBalance(rows,100,'2027-01-01'),103.05);
});
test('legacy date-only records retain their literal accounting day',()=>{
 assert.equal(math.ledgerBalance([expense('2026-10-31',25),expense('2026-11-01',10.25)],100,'2026-11-01'),89.75);
 assert.equal(math.budgetTransactionDay('2026-11-01'),'2026-11-01');
});
test('month membership agrees with local calendar including date-only records',()=>{
 assert.equal(math.budgetTransactionDay(new Date(2026,10,1,0,30).toISOString()),'2026-11-01');
 assert.equal(math.budgetTransactionDay(new Date(2026,9,31,23,30).toISOString()),'2026-10-31');
 assert.equal(math.budgetTransactionMonth(new Date(2026,10,1,0,30).toISOString()),'2026-11');
 assert.equal(math.budgetTransactionMonth('2026-11-01'),'2026-11');
});
test('malformed dates cannot silently contribute to current balance',()=>{
 for(const value of ['not-a-date','2026-02-30','2026-11-01Tgarbage',''])assert.equal(math.budgetTransactionDay(value),null);
 assert.equal(math.ledgerBalance([expense('2026-11-01Tgarbage',250)],1000,'2026-11-01'),1000);
});

test('monthly report and daily grid agree across month rollover for both members',async()=>{
 const {buildMonthlyBudgetReport}=await import('../utils/budgetMonthlyReport.ts');
 const {buildBudgetDayMoney}=await import('../utils/budgetDayMoney.ts');
 const rows=[
  {...expense(new Date(2026,9,31,23,30).toISOString(),99.99),id:'old',category:'food',memberId:'a'},
  {...expense(new Date(2026,10,1,0,30).toISOString(),250.05),id:'new',category:'food',memberId:'b'},
  {...expense('2026-11-01',0.15),id:'legacy',category:'food',memberId:'a'}
 ];
 const month=new Date(2026,10,1);
 const report=buildMonthlyBudgetReport(rows,[{id:'food',label:'Продукты'}],{food:300},month);
 assert.equal(report.expense,250.20);
 assert.equal(report.previousMonthExpense,99.99);
 assert.equal(report.plannedSpent,250.20);
 assert.equal(report.plannedRemaining,49.80);
 assert.equal(buildBudgetDayMoney(rows,month)[1].expense,250.20);
 const selected=rows.filter(tx=>math.budgetTransactionMonth(tx.date)==='2026-11');
 assert.equal(math.mandatoryPaymentStates([{id:'bill',name:'Интернет',amount:250.05}],selected.map(tx=>({...tx,linkedExpenseId:tx.id==='new'?'bill':undefined})),[])[0].amountNeeded,0);
});

test('history groups, date filters and previous-day spending keep legacy date-only records on their day',async()=>{
 const {groupBudgetTransactions,filterBudgetPeriod,budgetSpendForDay}=await import('../utils/budgetUi.ts');
 const rows=[
  {...expense(new Date(2026,9,31,23,30).toISOString(),99.99),id:'old'},
  {...expense(new Date(2026,10,1,0,30).toISOString(),250.05),id:'new'},
  {...expense('2026-11-01',0.15),id:'legacy'}
 ];
 const month=new Date(2026,10,1);
 assert.deepEqual(groupBudgetTransactions(rows).map(g=>[g.date,g.dayExpense]),[['2026-11-01',250.20],['2026-10-31',99.99]]);
 assert.deepEqual(filterBudgetPeriod(rows,'current_month',month).map(tx=>tx.id),['new','legacy']);
 assert.deepEqual(filterBudgetPeriod(rows,'custom',month,'2026-11-01','2026-11-01').map(tx=>tx.id),['new','legacy']);
 assert.equal(budgetSpendForDay(rows,month),250.20);
 assert.equal(budgetSpendForDay(rows,month,-1),99.99);
});
