import test from 'node:test';
import assert from 'node:assert/strict';
import {assertMandatoryPaymentUnchanged,projectDebtHistoryLinks,assertDebtLinkHistorySafe} from '../utils/debtEdit.ts';
import {resolveDebtExpenseLink,resolveExpenseDebtLink,projectResolvedDebtLinks,planMandatoryDebtChanges,computeDebtMonthPaymentStatus} from '../utils/debtPaymentSync.ts';
const now=new Date(), month=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
const debt={id:'d',name:'Кредит',totalAmount:1000.5,currentBalance:1000.5,monthlyPayment:125.5,linkedExpenseId:'e'};
const bill={id:'e',name:'Кредит',amount:125.5,day:15,remind:false};
const settings={mandatoryExpenses:[bill],manualPaidExpenses:{}};
test('unique reverse-only link is resolved from either surface, without changing stored data',()=>{
 assert.equal(resolveDebtExpenseLink(debt,[bill],[debt]).expense.id,'e');
 assert.equal(resolveExpenseDebtLink(bill,[debt],[bill]).debt.id,'d');
 assert.equal(projectResolvedDebtLinks([bill],[debt])[0].linkedDebtId,'d');
 assert.equal(bill.linkedDebtId,undefined);
});
test('forward-only link is supported and competing or dangling links are rejected',()=>{
 const forward={...bill,linkedDebtId:'d'}, d={...debt,linkedExpenseId:null};
 assert.equal(resolveExpenseDebtLink(forward,[d],[forward]).debt.id,'d');
 assert.equal(resolveDebtExpenseLink(d,[forward],[d]).expense.id,'e');
 for(const debts of [[debt,{...debt,id:'other'}],[{...debt,linkedExpenseId:'missing'}],[]]){
  assert.equal(resolveExpenseDebtLink(forward,debts,[forward]).conflict,true);
 }
 assert.equal(resolveDebtExpenseLink(debt,[{...bill,linkedDebtId:'other'}],[debt]).conflict,true);
 assert.equal(resolveDebtExpenseLink(debt,[],[debt]).conflict,true);
});
test('reverse-only mark uses exact principal adjustment and undo restores it',()=>{
 const {debtChanges}=planMandatoryDebtChanges(['e','e'],[debt],[],settings,now,true);
 assert.equal(debtChanges.length,1);assert.equal(debtChanges[0].expected,debt);
 assert.equal(debtChanges[0].changes.currentBalance,875);
 const paid={...debt,...debtChanges[0].changes};
 const undo=planMandatoryDebtChanges(['e'],[paid],[],{...settings,manualPaidExpenses:{[month]:['e']}},now,false);
 assert.equal(undo.debtChanges[0].changes.currentBalance,1000.5);
 assert.equal(undo.debtChanges[0].changes.manualPaymentAdjustment,null);
});
test('ambiguous links fail before any principal mutation',()=>{
 assert.throws(()=>planMandatoryDebtChanges(['e'],[debt,{...debt,id:'other'}],[],settings,now,true),/неоднозначна/);
});
test('stale obligation lists or month marks cannot be used for writes',()=>{
 assert.throws(()=>assertMandatoryPaymentUnchanged(settings,[{...bill,amount:200}],{}),/изменились/);
 assert.throws(()=>assertMandatoryPaymentUnchanged(settings,[bill],{[month]:['e']}),/изменились/);
 assert.doesNotThrow(()=>assertMandatoryPaymentUnchanged(settings,[{remind:false,day:15,amount:125.5,name:'Кредит',id:'e'}],{[month]:[]}));
});
test('history remains attached to a reverse-only link and allows reciprocal repair',()=>{
 const previous=projectDebtHistoryLinks([bill],debt);
 assert.throws(()=>assertDebtLinkHistorySafe(previous,[bill],{[month]:['e']}),/истори/i);
 assert.doesNotThrow(()=>assertDebtLinkHistorySafe(previous,[{...bill,linkedDebtId:'d'}],{[month]:['e']}));
});
test('historical mark captures the debt without changing current principal',()=>{
 const past=new Date(now.getFullYear(),now.getMonth()-1,1);
 const result=planMandatoryDebtChanges(['e'],[debt],[],settings,past,true);
 assert.deepEqual(result.debtChanges[0].changes,{});assert.equal(result.debtChanges[0].expected,debt);
});
test('date-only transaction on first day belongs to the local month',()=>{
 const m=new Date(2026,11,1,12);
 const status=computeDebtMonthPaymentStatus(debt,bill,[{id:'t',type:'expense',date:'2026-12-01',amount:125.5,linkedDebtId:'d'}],settings,m);
 assert.equal(status.status,'paid');
});
