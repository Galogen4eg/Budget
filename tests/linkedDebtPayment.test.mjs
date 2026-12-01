import test from 'node:test';
import assert from 'node:assert/strict';
import {planLinkedDebtPaymentChange} from '../utils/debtPaymentSync.ts';
const now=new Date();
const month=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
const debt={id:'d',name:'Кредит',totalAmount:10000,currentBalance:350,monthlyPayment:1000,linkedExpenseId:'e'};
const bill={id:'e',name:'Кредит',amount:1000,linkedDebtId:'d'};
const settings={manualPaidExpenses:{}};
test('budget payment and cancellation use the same actual principal adjustment as the debt card',()=>{
 const first=planLinkedDebtPaymentChange(debt,bill,[],settings,now,true);
 assert.equal(first.changes.currentBalance,0);
 assert.equal(first.changes.manualPaymentAdjustment.amount,350);
 const second=planLinkedDebtPaymentChange({...debt,...first.changes},bill,[],{manualPaidExpenses:{[month]:['e']}},now,false);
 assert.equal(second.changes.currentBalance,350);
 assert.equal(second.balanceRestored,true);
});
test('saving an unchanged paid bill does not deduct again',()=>{
 const result=planLinkedDebtPaymentChange({...debt,paidThisMonth:true},bill,[],{manualPaidExpenses:{[month]:['e']}},now,true);
 assert.deepEqual(result.changes,{});
});
test('historical mark never alters current principal',()=>{
 const old=new Date(now.getFullYear(),now.getMonth()-1,1);
 assert.deepEqual(planLinkedDebtPaymentChange(debt,bill,[],settings,old,true).changes,{});
});
test('a transaction-backed partial payment cannot trigger another full deduction',()=>{
 const tx={id:'t',type:'expense',amount:100,date:now.toISOString(),linkedDebtId:'d'};
 assert.throws(()=>planLinkedDebtPaymentChange(debt,bill,[tx],settings,now,true),/операци/i);
});
test('existing debt-only paid flag can be synchronized without deducting again',()=>{
 const result=planLinkedDebtPaymentChange({...debt,paidThisMonth:true},bill,[],settings,now,true);
 assert.deepEqual(result.changes,{});
});
test('an unrelated debt cannot be adjusted by a bill',()=>{
 assert.throws(()=>planLinkedDebtPaymentChange({...debt,id:'other'},bill,[],settings,now,true),/связ/i);
});
