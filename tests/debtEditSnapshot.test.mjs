import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDebtEditUnchanged} from '../utils/debtEdit.ts';
const debt={id:'d',name:'Кредит',totalAmount:1000.5,currentBalance:1000.5,monthlyPayment:125.5,color:'#4a7c59',linkedExpenseId:'bill',memberId:'b',paidThisMonth:false};
const paid={...debt,currentBalance:875,paidThisMonth:true,manualPaymentAdjustment:{month:'2026-12',amount:125.5,balanceAfter:875}};
test('unchanged form may save, including legacy optional fields',()=>{
 assert.doesNotThrow(()=>assertDebtEditUnchanged(debt,{...debt,manualPaymentAdjustment:null}));
});
test('stale form cannot overwrite another member payment',()=>{
 assert.throws(()=>assertDebtEditUnchanged(debt,paid),/изменился после открытия/);
});
test('same balance does not conceal changed payment history',()=>{
 assert.throws(()=>assertDebtEditUnchanged(paid,{...paid,manualPaymentAdjustment:{...paid.manualPaymentAdjustment,month:'2027-01'}}),/изменился/);
});
test('changes to linked payment, owner or loan amount reject stale form',()=>{
 for(const patch of [{linkedExpenseId:null},{memberId:'a'},{monthlyPayment:200},{name:'Другое название'},{totalAmount:2000}])assert.throws(()=>assertDebtEditUnchanged(debt,{...debt,...patch}),/изменился/);
});
test('payment metadata field ordering does not cause a false conflict',()=>{
 assert.doesNotThrow(()=>assertDebtEditUnchanged(paid,{...paid,manualPaymentAdjustment:{balanceAfter:875,amount:125.5,month:'2026-12'}}));
});
test('missing baseline cannot silently permit an update',()=>{
 assert.throws(()=>assertDebtEditUnchanged(null,debt),/изменился/);
});
