import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
const tx=(id,memberId,type,amount,category,extra={})=>({id,memberId,type,amount,category,date:'2026-11-23',note:'',...extra});
const salary=tx('salary','a','income',100000,'salary');
const deposit=tx('deposit','a','expense',6000.15,'savings',{linkedGoalId:'g'});
const external=tx('external','b','expense',2000.25,'savings',{externalSavingsConfirmed:true});
const withdrawal=tx('withdrawal','b','income',1000.1,'savings',{linkedGoalId:'g'});
const project=(current,previous=[],overrides={})=>calculateFamilyBudgetProjection({transactions:[...previous,...current],monthTransactions:current,bills:[],categories:[],manuallyPaidIds:[],initialBalance:0,savingsRate:10,manualReservedAmount:0,goalSavedAmounts:[6000.15],...overrides});
test('current month savings transfer is not reserved twice',()=>{
 const p=project([salary,deposit]);
 assert.equal(p.ledger,93999.85);assert.equal(p.savingsReserve,3999.85);assert.equal(p.availableBalance,90000);
});
test('two family members, external savings and withdrawal retain exact kopecks',()=>{
 const p=project([salary,deposit,external,withdrawal],[],{manualReservedAmount:300.05});
 assert.equal(p.ledger,92999.7);assert.equal(p.savingsReserve,2999.7);assert.equal(p.availableBalance,89699.95);
});
test('excess deposit never makes reserve negative',()=>{
 const p=project([salary,tx('big','a','expense',15000,'savings',{linkedGoalId:'g'})]);assert.equal(p.savingsReserve,0);assert.equal(p.availableBalance,85000);
});
test('withdrawal without this month deposits cannot reserve above monthly plan',()=>{
 const p=project([salary,withdrawal]);assert.equal(p.savingsReserve,10000);assert.equal(p.availableBalance,91000.1);
});
test('prior months and unconfirmed note matches do not fulfill current month savings plan',()=>{
 const p=project([salary,tx('other','a','expense',500,'food',{note:'копилка'})],[{...deposit,date:'2026-10-23'}]);assert.equal(p.savingsReserve,10000);assert.equal(p.ledger,93499.85);
});
test('explicit savings category counts, disabled rate and independent manual reserve preserved',()=>{
 const legacy=tx('legacy','b','expense',200,'transfer_savings');assert.equal(project([salary,legacy]).savingsReserve,9800);
 const p=project([salary,deposit],[],{savingsRate:0,manualReservedAmount:100});assert.equal(p.savingsReserve,0);assert.equal(p.availableBalance,93899.85);
});
