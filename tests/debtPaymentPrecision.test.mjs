import test from 'node:test';
import assert from 'node:assert/strict';
import {computeDebtMonthPaymentStatus} from '../utils/debtPaymentSync.ts';
const month=new Date(2026,11,1,12);
const debt={id:'d',name:'Кредит',totalAmount:100,currentBalance:100,monthlyPayment:0.8};
const tx=(amount,i)=>({id:String(i),type:'expense',amount,date:month.toISOString(),linkedDebtId:'d',note:'Кредит',memberId:'a'});
test('decimal instalments equal to the full amount are paid',()=>{
 const status=computeDebtMonthPaymentStatus(debt,undefined,[tx(0.1,1),tx(0.7,2)],{},month);
 assert.equal(status.status,'paid');
 assert.equal(status.paidAmount,0.8);
 assert.equal(status.remainingAmount,0);
});
test('one kopeck outstanding is not paid and remains visible',()=>{
 const status=computeDebtMonthPaymentStatus(debt,undefined,[tx(0.79,1)],{},month);
 assert.equal(status.status,'partially_paid');
 assert.equal(status.remainingAmount,0.01);
 assert.match(status.displayStatusText,/0,01/);
});
test('overpayment does not produce negative remainder',()=>{
 const status=computeDebtMonthPaymentStatus(debt,undefined,[tx(0.81,1)],{},month);
 assert.equal(status.status,'paid');
 assert.equal(status.remainingAmount,0);
});
test('no transactions leave the exact scheduled payment outstanding',()=>{
 const status=computeDebtMonthPaymentStatus(debt,undefined,[],{},month);
 assert.equal(status.status,'unpaid');
 assert.equal(status.remainingAmount,0.8);
});

test('recorded payment from a previous month does not mark the new month paid',()=>{
 const now=new Date();
 const prev=new Date(now.getFullYear(),now.getMonth()-1,1);
 const key=prev.getFullYear()+'-'+String(prev.getMonth()+1).padStart(2,'0');
 const status=computeDebtMonthPaymentStatus({...debt,paidThisMonth:true,manualPaymentAdjustment:{month:key,amount:0.8,balanceAfter:99.2}},undefined,[],{},now);
 assert.equal(status.status,'unpaid');
});

test('explicit link to another debt cannot be overridden by matching text',()=>{
 const status=computeDebtMonthPaymentStatus(debt,undefined,[{...tx(0.8,1),linkedDebtId:'other',category:'debts'}],{},month);
 assert.equal(status.status,'unpaid');
});
test('explicit link to another bill cannot be overridden by matching keywords',()=>{
 const bill={id:'bill',linkedDebtId:'d',name:'Кредит',amount:0.8,keywords:['кредит']};
 const status=computeDebtMonthPaymentStatus(debt,bill,[{...tx(0.8,1),linkedDebtId:undefined,linkedExpenseId:'other',category:'debts'}],{},month);
 assert.equal(status.status,'unpaid');
});
test('conflicting explicit debt and expense links never credit the second debt',()=>{
 const bill={id:'bill',linkedDebtId:'d',name:'Кредит',amount:0.8};
 const status=computeDebtMonthPaymentStatus(debt,bill,[{...tx(0.8,1),linkedDebtId:'other',linkedExpenseId:'bill'}],{},month);
 assert.equal(status.status,'unpaid');
});
