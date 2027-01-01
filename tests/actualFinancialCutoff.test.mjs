import test from 'node:test';
import assert from 'node:assert/strict';
import {actualTransactionsThrough,ledgerBalance,ledgerBalanceAsOf,budgetTransactionDay,monthlyMoneyTotals} from '../utils/budgetFinancialMath.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
import {projectSavingsAccount} from '../utils/savingsAccount.ts';
import {buildMonthlyBudgetReport} from '../utils/budgetMonthlyReport.ts';
import {forecastUntilSalary} from '../utils/budgetPlanning.ts';
import {solisEligibleExpenses} from '../utils/solisTrend.ts';
const today='2027-01-01';
const tx=(id,amount,type,date,extra={})=>({id,amount,type,date,memberId:'a',category:'food',...extra});
const input=(transactions,extra={})=>({transactions,monthTransactions:transactions.filter(x=>x.date.startsWith('2027-01')),bills:[],categories:[],manuallyPaidIds:[],initialBalance:1000,initialBalanceDate:today,enableSmartReserve:true,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[],asOfDay:today,...extra});
test('today inclusive; future dates and malformed rows excluded, no mutation or ledger replacement',()=>{
 const rows=[tx('before',30,'expense','2026-12-31'),tx('same',50.25,'income',today),tx('late',10,'expense','2027-01-01T23:59:59'),tx('future',5000,'income','2027-01-10'),tx('bad',50000,'income','2027-02-31')];
 const snapshot=JSON.stringify(rows);assert.deepEqual(actualTransactionsThrough(rows,today).map(x=>x.id),['before','same','late']);
 assert.equal(ledgerBalanceAsOf(rows,1000,today,today),1040.25);assert.equal(ledgerBalance(rows,1000,today),6040.25);assert.equal(JSON.stringify(rows),snapshot);
});
test('main account as-of uses signed or explicit zero anchor; future/malformed anchor fails closed',()=>{
 const rows=[tx('a',12.34,'expense',today)];
 assert.equal(ledgerBalanceAsOf(rows,0,undefined,today),-12.34);assert.equal(ledgerBalanceAsOf(rows,-10,today,today),-22.34);
 assert.equal(ledgerBalanceAsOf(rows,100,'2027-01-02',today),null);assert.equal(ledgerBalanceAsOf(rows,100,'2027-02-31',today),null);assert.equal(ledgerBalanceAsOf(rows,100,today,'2027-02-31'),null);
 const p=calculateFamilyBudgetProjection(input(rows,{initialBalanceDate:'2027-01-02'}));assert.equal(p.actualLedger,null);assert.equal(p.ledgerKnown,false);
});
test('same-calendar-day conversion of ISO offset, not UTC substring',()=>{
 const local=new Date('2027-01-01T04:30:00Z'),day=budgetTransactionDay(local.toISOString());
 const crossing=tx('cross',100,'income','2027-01-01T03:00:00Z'),next=tx('next',900,'income','2027-01-02T18:00:00Z');
 const dayKey=budgetTransactionDay(crossing.date);assert.equal(dayKey,day);
 assert.deepEqual(actualTransactionsThrough([crossing,next],day).map(x=>x.id),['cross']);
});
test('future salary and linked payment do not alter todays cash, reserve, or actual flow',()=>{
 const bills=[{id:'rent',name:'Аренда',amount:200,day:10}];
 const fact=[tx('salary',500,'income',today,{category:'salary'}),tx('partial',40,'expense',today,{linkedExpenseId:'rent'})];
 const future=[tx('salary-future',5000,'income','2027-01-10',{category:'salary'}),tx('rent-future',160,'expense','2027-01-10',{linkedExpenseId:'rent'})];
 const p=calculateFamilyBudgetProjection(input([...fact,...future],{bills,savingsRate:10}));assert.equal(p.ledger,1460);assert.equal(p.mandatoryReserve,160);assert.equal(p.monthlySalary,500);assert.equal(p.savingsReserve,50);assert.equal(p.availableBalance,1250);assert.equal(p.monthlyPaymentStates[0].isPaid,false);
 assert.deepEqual(monthlyMoneyTotals(actualTransactionsThrough([...fact,...future],today)),{income:500,expense:40,net:460});
 const earlier=calculateFamilyBudgetProjection(input(fact,{bills,savingsRate:10}));assert.equal(earlier.availableBalance,p.availableBalance);
 const next=calculateFamilyBudgetProjection(input([...fact,...future],{bills,savingsRate:10,asOfDay:'2027-01-10'}));assert.equal(next.monthlyPaymentStates[0].isPaid,true);
});
test('personal display payment context respects as-of without dropping legitimate other-member actual payments',()=>{
 const bill={id:'rent',name:'Аренда',amount:200,day:10};
 const other=[tx('paid',40,'expense',today,{memberId:'b',linkedExpenseId:'rent'}),tx('future',160,'expense','2027-01-10',{memberId:'b',linkedExpenseId:'rent'})];
 const p=calculateFamilyBudgetProjection(input([],{bills:[bill],paymentContext:{bills:[bill],transactions:other,manuallyPaidIds:[]}}));assert.equal(p.mandatoryReserve,160);assert.equal(p.ledger,1000);
});
test('main and savings as-of conserve their aggregate before and after a legacy future internal transfer',()=>{
 const rows=[tx('transfer',500,'expense','2027-01-10',{savingsAccountScope:'shared'})];
 for(const asOf of [today,'2027-01-10']){
 const main=ledgerBalanceAsOf(rows,1000,today,asOf),saving=projectSavingsAccount({opening:{amount:500,date:today},transactions:rows,scope:{kind:'shared'},asOf});assert.equal(main+saving.balance,1500);
 }
 assert.equal(ledgerBalanceAsOf(rows,1000,today,today),1000);
});
test('actual report shows selected calendar month without future records; full booked history remains accessible',()=>{
 const rows=[tx('a',20.07,'expense',today),tx('b',89.99,'expense','2027-01-11'),tx('c',100,'income',today),tx('d',1000,'income','2027-01-11'),tx('prior',30,'expense','2026-12-31')];
 const month=new Date(2027,0,1);const actual=buildMonthlyBudgetReport(actualTransactionsThrough(rows,today),[{id:'food',label:'Продукты'}],{food:50},month);assert.equal(actual.expense,20.07);assert.equal(actual.income,100);assert.equal(actual.overBudget,0);assert.equal(actual.previousMonthExpense,30);
 assert.equal(buildMonthlyBudgetReport(rows,[{id:'food',label:'Продукты'}],{food:50},month).expense,110.06);
 assert.equal(buildMonthlyBudgetReport(actualTransactionsThrough(rows,today),[],{},new Date(2027,1,1)).income,0);
});
test('month-end estimate starts with actual cash, reaches only remaining whole calendar days',()=>{
 const now=new Date(2027,0,15,12);const past=[tx('a',70,'expense','2027-01-03'),tx('b',70,'expense','2027-01-04')];
 const rows=[...past,tx('future-income',10000,'income','2027-01-20'),tx('outside-income',10000,'income','2027-02-01'),tx('outside-expense',1000,'expense','2027-02-02')];
 for(const ledgerRows of [past,rows]){
  const p=calculateFamilyBudgetProjection(input(ledgerRows,{asOfDay:'2027-01-15'}));const estimate=forecastUntilSalary({transactions:solisEligibleExpenses(ledgerRows,now),now,daysRemaining:16,totalBalance:p.ledger,reservedAmount:p.reservedAmount});assert.equal(estimate.projectedSpending,160);assert.equal(estimate.projectedFreeBalance,700);
 }
});
