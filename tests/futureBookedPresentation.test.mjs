import test from 'node:test';
import assert from 'node:assert/strict';
import {isFutureBudgetTransaction,actualTransactionsThrough,monthlyMoneyTotals,sumMoney,isSavingsAccountTransfer} from '../utils/budgetFinancialMath.ts';
test('future presentation uses local date-only semantics; same-day late timestamp is actual',()=>{
 const today='2027-01-15',sameDay=new Date(2027,0,15,23,59).toISOString(),nextDay=new Date(2027,0,16,0,1).toISOString();
 assert.equal(isFutureBudgetTransaction('2027-01-15',today),false);assert.equal(isFutureBudgetTransaction(sameDay,today),false);assert.equal(isFutureBudgetTransaction(nextDay,today),true);assert.equal(isFutureBudgetTransaction('2027-01-16',today),true);assert.equal(isFutureBudgetTransaction('2027-01-14',today),false);assert.equal(isFutureBudgetTransaction('2027-02-31',today),false);assert.equal(isFutureBudgetTransaction('2027-01-16','bad'),false);
 const rows=[{date:sameDay,type:'expense',amount:12.34},{date:'2027-01-20',type:'income',amount:100.01},{date:nextDay,type:'expense',amount:123.45},{date:'2027-01-20',type:'expense',amount:7.89,savingsAccountScope:'shared'},{date:'2027-01-20',type:'income',amount:1.23,savingsAccountScope:'shared'}];const future=rows.filter(tx=>isFutureBudgetTransaction(tx.date,today));
 assert.deepEqual(monthlyMoneyTotals(actualTransactionsThrough(rows,today)),{income:0,expense:12.34,net:-12.34});assert.deepEqual(monthlyMoneyTotals(future),{income:100.01,expense:123.45,net:-23.44});assert.equal(sumMoney(future.filter(t=>t.type==='expense'&&isSavingsAccountTransfer(t)).map(t=>t.amount)),7.89);assert.equal(sumMoney(future.filter(t=>t.type==='income'&&isSavingsAccountTransfer(t)).map(t=>t.amount)),1.23);
});
