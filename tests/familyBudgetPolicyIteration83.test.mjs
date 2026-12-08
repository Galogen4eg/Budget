import test from 'node:test';
import assert from 'node:assert/strict';
import {cashFlowTotals,monthlyMoneyTotals,ledgerBalance} from '../utils/budgetFinancialMath.ts';
import {effectiveBudgetMode,assertBudgetPolicyOwner,resolveBudgetOpening,visibleBudgetRecords,projectPersonalFinance,partitionMandatoryPayments,mergePersonalMandatoryPayments,displayBudgetMode,budgetDisplayPreferenceKey,projectPersonalDisplayFinance} from '../utils/familyBudgetPolicy.ts';

test('legacy households retain joint budget availability',()=>{
 assert.equal(effectiveBudgetMode(undefined,'family'),'family');
 assert.equal(effectiveBudgetMode(undefined,'personal'),'personal');
});
test('personal household policy overrides every personal preference',()=>{
 assert.equal(effectiveBudgetMode('personal','family'),'personal');
 assert.equal(effectiveBudgetMode('personal','personal'),'personal');
});
test('only the verified owner can change household policy',()=>{
 assert.doesNotThrow(()=>assertBudgetPolicyOwner('owner','owner'));
 assert.throws(()=>assertBudgetPolicyOwner('owner','other'));
 assert.throws(()=>assertBudgetPolicyOwner(undefined,'owner'));
});
test('strict personal visibility never includes unassigned records or another member',()=>{
 const rows=[{memberId:'a',id:1},{memberId:'b',id:2},{id:3}];
 assert.deepEqual(visibleBudgetRecords(rows,'personal','a'),[rows[0]]);
 assert.deepEqual(visibleBudgetRecords(rows,'personal',undefined),[]);
 assert.deepEqual(visibleBudgetRecords(rows,'family','a'),rows);
});
test('personal opening never inherits the shared amount or cutoff',()=>{
 const shared={amount:100000,date:'2026-01-01'};
 const personal={a:{amount:35000,date:'2026-02-01'},b:{amount:65000}};
 assert.deepEqual(resolveBudgetOpening('personal','a',shared,personal),personal.a);
 assert.deepEqual(resolveBudgetOpening('personal','b',shared,personal),personal.b);
 assert.deepEqual(resolveBudgetOpening('personal','missing',shared,personal),{amount:0});
 assert.deepEqual(resolveBudgetOpening('family','a',shared,personal),shared);
});

test('personal financial projection excludes shared balances, limits and payment status',()=>{
 const shared={initialBalance:90000,initialBalanceDate:'2025-01-01',savingsRate:20,targetMonthlyBudget:50000,manualReservedAmount:10000,categoryBudgets:{food:2000},mandatoryExpenses:[{id:'a',memberId:'a'},{id:'b',memberId:'b'},{id:'shared'}],manualPaidExpenses:{'2026-11':['a','b','shared']},personalInitialBalance:1000,personalSavingsRate:5};
 const personal=projectPersonalFinance(shared,'a');
 assert.equal(personal.initialBalance,1000);
 assert.equal(personal.initialBalanceDate,undefined);
 assert.equal(personal.savingsRate,5);
 assert.equal(personal.targetMonthlyBudget,0);
 assert.equal(personal.manualReservedAmount,0);
 assert.deepEqual(personal.categoryBudgets,{});
 assert.deepEqual(personal.mandatoryExpenses,[]);
 assert.deepEqual(personal.manualPaidExpenses,{});
 assert.equal(shared.initialBalance,90000);
 assert.equal(projectPersonalFinance(shared,undefined).initialBalance,0);
});


test('mandatory payment partition preserves amounts and historical months without cross-owner duplication',()=>{
 const expenses=[{id:'a1',memberId:'a',amount:1250},{id:'b1',memberId:'b',amount:700}];
 const paid={'2026-10':['a1','b1'],'2026-11':['b1','b1']};
 const result=partitionMandatoryPayments(expenses,paid,['a','b']);
 assert.deepEqual(result.issues,[]);
 assert.deepEqual(result.byMember.a,{mandatoryExpenses:[expenses[0]],manualPaidExpenses:{'2026-10':['a1']}});
 assert.deepEqual(result.byMember.b,{mandatoryExpenses:[expenses[1]],manualPaidExpenses:{'2026-10':['b1'],'2026-11':['b1']}});
 assert.equal(expenses.length,2);
 assert.deepEqual(paid['2026-11'],['b1','b1']);
});
test('migration detects ambiguous or invalid financial records instead of assigning them arbitrarily',()=>{
 const result=partitionMandatoryPayments([{id:'a1',memberId:'a'},{id:'a1',memberId:'b'},{id:'unknown'},{id:'c1',memberId:'c'}],{'2026-11':['unknown'],'bad':['a1']},['a','b']);
 assert.equal(result.issues.length,5);
 assert.equal(result.byMember.a.mandatoryExpenses.length,1);
 assert.equal(result.byMember.b.mandatoryExpenses.length,0);
});


test('personal payment document is authoritative and never falls back to shared obligations',()=>{
 const shared={initialBalance:90000,savingsRate:20,mandatoryExpenses:[{id:'old',memberId:'a'}],manualPaidExpenses:{'2026-11':['old']}};
 const personal={...shared,personalMandatoryExpenses:[{id:'new',memberId:'a'},{id:'foreign',memberId:'b'}],personalManualPaidExpenses:{'2026-11':['new','foreign']}};
 assert.deepEqual(projectPersonalFinance(personal,'a').mandatoryExpenses,[personal.personalMandatoryExpenses[0]]);
 assert.deepEqual(projectPersonalFinance(personal,'a').manualPaidExpenses,{'2026-11':['new']});
 assert.deepEqual(projectPersonalFinance(shared,'a').mandatoryExpenses,[]);
 assert.deepEqual(projectPersonalFinance(shared,'a').manualPaidExpenses,{});
});


test('return to shared mode retains current personal edits and payment history, not stale originals',()=>{
 const result=mergePersonalMandatoryPayments([
 {memberId:'a',mandatoryExpenses:[{id:'a1',memberId:'a',amount:1500}],manualPaidExpenses:{'2026-10':['a1']}},
 {memberId:'b',mandatoryExpenses:[{id:'b2',memberId:'b',amount:800}],manualPaidExpenses:{'2026-10':['b2'],'2026-11':['b2']}}
 ],['a','b']);
 assert.deepEqual(result.issues,[]);
 assert.deepEqual(result.mandatoryExpenses.map(e=>[e.id,e.amount]),[['a1',1500],['b2',800]]);
 assert.deepEqual(result.manualPaidExpenses,{'2026-10':['a1','b2'],'2026-11':['b2']});
});
test('return to shared mode blocks missing members and duplicate or foreign records',()=>{
 const result=mergePersonalMandatoryPayments([
 {memberId:'a',mandatoryExpenses:[{id:'x',memberId:'a'},{id:'x',memberId:'a'},{id:'foreign',memberId:'b'}],manualPaidExpenses:{'2026-11':['missing']}}
 ],['a','b']);
 assert.ok(result.issues.length>=4);
});

test('hide shared is a reversible display choice, not an access-policy mutation',()=>{
 assert.equal(displayBudgetMode('family','family',true),'personal');
 assert.equal(displayBudgetMode('family','family',false),'family');
 assert.equal(displayBudgetMode('personal','family',false),'personal');
 assert.notEqual(budgetDisplayPreferenceKey('f','a'),budgetDisplayPreferenceKey('f','b'));
 assert.notEqual(budgetDisplayPreferenceKey('f','a'),budgetDisplayPreferenceKey('g','a'));
});
test('personal display keeps only owned shared bills and personal opening and limits',()=>{
 const shared={initialBalance:50000,savingsRate:25,categoryBudgets:{food:900},mandatoryExpenses:[{id:'a',memberId:'a'},{id:'b',memberId:'b'},{id:'joint'}],manualPaidExpenses:{'2026-11':['a','b','joint']},personalInitialBalance:123.45,personalCategoryBudgets:{food:100}};
 const before=structuredClone(shared);
 const display=projectPersonalDisplayFinance(shared,'a');
 assert.equal(display.initialBalance,123.45);
 assert.deepEqual(display.categoryBudgets,{food:100});
 assert.deepEqual(display.mandatoryExpenses,[shared.mandatoryExpenses[0]]);
 assert.deepEqual(display.manualPaidExpenses,{'2026-11':['a']});
 assert.deepEqual(shared,before);
 const unknown=projectPersonalDisplayFinance(shared,undefined);
 assert.equal(unknown.initialBalance,0);
 assert.deepEqual(unknown.mandatoryExpenses,[]);
});


test('personal display selections never alter the authoritative two-member records',()=>{
 const records=[{id:'a',memberId:'member-a',amount:123.45},{id:'b',memberId:'member-b',amount:9999},{id:'unassigned',amount:777}];
 const before=structuredClone(records);
 assert.deepEqual(visibleBudgetRecords(records,'personal','member-a').map(r=>r.id),['a']);
 assert.deepEqual(visibleBudgetRecords(records,'personal','member-b').map(r=>r.id),['b']);
 assert.deepEqual(visibleBudgetRecords(records,'personal',undefined),[]);
 assert.deepEqual(visibleBudgetRecords(records,'family','member-a'),before);
 assert.deepEqual(records,before);
 assert.notEqual(budgetDisplayPreferenceKey('household','user-a'),budgetDisplayPreferenceKey('household','user-b'));
 assert.equal(displayBudgetMode('family','family',true),'personal');
 assert.equal(displayBudgetMode('family','family',false),'family');
});


test('personal finance uses the personal opening and exact owned cash flow without reclassifying transfers',()=>{
 const settings={initialBalance:90000,savingsRate:25,personalInitialBalance:123.45,personalSavingsRate:10,mandatoryExpenses:[]};
 const txs=[
 {id:'income',memberId:'a',type:'income',amount:500,date:'2026-12-01'},
 {id:'generic-transfer',memberId:'a',type:'expense',amount:100.01,category:'transfer',date:'2026-12-02'},
 {id:'confirmed-savings',memberId:'a',type:'expense',amount:50.25,savingsAccountScope:'personal',date:'2026-12-02'},
 {id:'other',memberId:'b',type:'expense',amount:9999,date:'2026-12-02'},
 {id:'unassigned',type:'income',amount:777,date:'2026-12-02'}];
 const personal=projectPersonalDisplayFinance(settings,'a'),own=visibleBudgetRecords(txs,'personal','a');
 assert.equal(personal.initialBalance,123.45);
 assert.deepEqual(monthlyMoneyTotals(own),{income:500,expense:100.01,net:399.99});
 assert.deepEqual(cashFlowTotals(own),{income:500,expense:150.26,net:349.74});
 assert.equal(ledgerBalance(own,personal.initialBalance),473.19);
 assert.equal(txs.length,5);
 assert.equal(settings.initialBalance,90000);
});
