import test from 'node:test';
import assert from 'node:assert/strict';
import {planDebtPaymentToggle} from '../utils/debtPaymentToggle.ts';

const month='2026-12';
const debt={totalAmount:10000,currentBalance:350,monthlyPayment:1000,paidThisMonth:false};
const toggle=(d,paid,expected=1000,key=month)=>planDebtPaymentToggle(d,paid,expected,key);
test('final instalment and its reversal restore only the actual principal reduction',()=>{
 const first=toggle(debt,false);
 assert.equal(first.changes.currentBalance,0);
 assert.equal(first.changes.manualPaymentAdjustment.amount,350);
 const second=toggle({...debt,...first.changes},true);
 assert.equal(second.changes.currentBalance,350);
 assert.equal(second.changes.paidThisMonth,false);
 assert.equal(second.changes.manualPaymentAdjustment,null);
 assert.equal(second.balanceRestored,true);
});
test('reversal is independent of a later monthly instalment change',()=>{
 const first=toggle({...debt,currentBalance:2000},false);
 const second=toggle({...debt,...first.changes,monthlyPayment:1500},true,1500);
 assert.equal(second.changes.currentBalance,2000);
});
test('legacy marker without a recorded deduction is cleared without guessing money',()=>{
 const result=toggle({...debt,paidThisMonth:true},true);
 assert.equal(result.changes.currentBalance,350);
 assert.equal(result.changes.paidThisMonth,false);
 assert.equal(result.balanceRestored,false);
});
test('a later manual balance edit is never overwritten by reversal',()=>{
 const first=toggle(debt,false);
 const result=toggle({...debt,...first.changes,currentBalance:120},true);
 assert.equal(result.changes.currentBalance,120);
 assert.equal(result.balanceRestored,false);
});
test('a surviving adjustment prevents duplicate deduction in the same month',()=>{
 const first=toggle({...debt,currentBalance:3000},false);
 assert.throws(()=>toggle({...debt,...first.changes,paidThisMonth:false},false),/остаток/i);
});
test('new month can record a new adjustment without reversing last month',()=>{
 const first=toggle({...debt,currentBalance:3000},false);
 const second=toggle({...debt,...first.changes},false,1000,'2027-01');
 assert.equal(second.changes.currentBalance,1000);
 assert.equal(second.changes.manualPaymentAdjustment.month,'2027-01');
});
test('linked instalment fallback and kopecks remain exact',()=>{
 const first=toggle({...debt,totalAmount:10,currentBalance:0.35,monthlyPayment:0},false,0.8);
 assert.equal(first.changes.manualPaymentAdjustment.amount,0.35);
 assert.equal(toggle({...debt,totalAmount:10,...first.changes},true).changes.currentBalance,0.35);
});
test('invalid balances and zero payment are rejected',()=>{
 assert.throws(()=>toggle({...debt,currentBalance:-1},false));
 assert.throws(()=>toggle(debt,false,0));
 assert.throws(()=>toggle({...debt,totalAmount:100,currentBalance:350},false));
});
