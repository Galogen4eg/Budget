import test from 'node:test';
import assert from 'node:assert/strict';
import {mandatoryPaymentStates,linkedPaymentAmountState} from '../utils/budgetFinancialMath.ts';
import {computeDebtMonthPaymentStatus,planLinkedDebtPaymentChange,planMandatoryDebtChanges} from '../utils/debtPaymentSync.ts';
import {assertLinkedAmountRepairConfirmed,planDebtExpenseLink,assertMandatoryPaymentUnchanged,assertDebtLinkHistorySafe,assertLinkedAmountBundleSafe} from '../utils/debtEdit.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
import {reserveSelection} from '../utils/reserveSelection.ts';
const day=new Date(2027,0,15,12),month='2027-01',asOfDay='2027-01-15';
const bill={id:'b',name:'Кредит',amount:100,day:10,linkedDebtId:'d',remind:false};
const debt={id:'d',name:'Кредит',monthlyPayment:120,totalAmount:1000,currentBalance:500,linkedExpenseId:'b'};
const tx={id:'p',type:'expense',amount:40,linkedExpenseId:'b',date:'2027-01-05',category:'debts'};
const settings={mandatoryExpenses:[bill],manualPaidExpenses:{[month]:['b']}};
const context={bills:[bill],debts:[debt],asOfDay};
test('mismatched schedule retains persisted evidence, reserves larger due amount, blocks both paid statuses and toggles',()=>{
 for(const amount of [0,40,120,200]){
  const rows=amount?[{...tx,amount}]:[];
  const state=mandatoryPaymentStates([bill],rows,['b'],[debt])[0];
  const status=computeDebtMonthPaymentStatus(debt,bill,rows,settings,day,context);
  assert.equal(state.amountMismatch,true);assert.equal(status.amountMismatch,true);assert.equal(state.isPaid,false);assert.equal(status.isPaid,false);
  assert.equal(state.isManuallyPaid,true);assert.equal(state.paidAmount,amount);assert.equal(status.paidAmount,amount);
  assert.equal(state.amountNeeded,Math.max(0,120-amount));assert.equal(status.remainingAmount,state.amountNeeded);
  assert.throws(()=>planLinkedDebtPaymentChange(debt,bill,rows,settings,day,false,context),/Суммы/);
  assert.throws(()=>planLinkedDebtPaymentChange(debt,bill,rows,{...settings,manualPaidExpenses:{}},day,true,context),/Суммы/);
  assert.equal(reserveSelection([{expense:bill,...state}],new Set(['b'])).ids.length,0);
 }
 assert.equal(debt.currentBalance,500);assert.deepEqual(settings.manualPaidExpenses,{[month]:['b']});
});
test('both amount directions, exact kopecks, reverse-only and forward-only, missing or zero debt amount require repair',()=>{
 assert.deepEqual(linkedPaymentAmountState(99.99,99.99),{amountMismatch:false,requiredKopecks:9999});
 assert.equal(linkedPaymentAmountState(100.01,100).requiredKopecks,10001);
 for(const monthlyPayment of [undefined,0,99.99]){
  const d={...debt,monthlyPayment};
  for(const [b,z] of [[bill,{...d,linkedExpenseId:null}],[{...bill,linkedDebtId:null},d]]){
   const state=mandatoryPaymentStates([b],[tx],[],[z])[0];
   assert.equal(state.amountMismatch,true);assert.equal(state.amountNeeded,60);
   assert.equal(computeDebtMonthPaymentStatus(z,b,[tx],{},day,{bills:[b],debts:[z],asOfDay}).remainingAmount,60);
  }
 }
});
test('conservative reserve uses confirmed amount exactly once across shared projection',()=>{
 const p=calculateFamilyBudgetProjection({transactions:[tx],monthTransactions:[tx],bills:[bill],debts:[debt],categories:[],manuallyPaidIds:['b'],initialBalance:1000,asOfDay,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[]});
 assert.equal(p.ledger,960);assert.equal(p.mandatoryReserve,80);assert.equal(p.availableBalance,880);
});
test('existing mismatched pair cannot be incidentally normalized; intentional debt edit synchronizes amount without history or principal rewrite',()=>{
 assert.throws(()=>assertLinkedAmountRepairConfirmed([bill],debt,{...debt,name:'Переименовано'},false),/Подтвердите/);
 const next={...debt,monthlyPayment:125.55};
 assert.doesNotThrow(()=>assertLinkedAmountRepairConfirmed([bill],debt,next,true));
 const updated=planDebtExpenseLink([bill],next);assert.equal(updated[0].amount,125.55);assert.equal(bill.amount,100);
 assert.equal(next.currentBalance,500);assert.deepEqual(settings.manualPaidExpenses,{[month]:['b']});
 assert.throws(()=>assertMandatoryPaymentUnchanged(settings,[{...bill,amount:101}],settings.manualPaidExpenses),/изменились/);
 assert.throws(()=>assertMandatoryPaymentUnchanged(settings,[bill],{}),/изменились/);
});
test('direct debt-ID transaction history prevents link reassignment; same linked amount edit is allowed',()=>{
 const linkedDebtRow={linkedDebtId:'d'};
 assert.throws(()=>assertDebtLinkHistorySafe([bill],[{...bill,linkedDebtId:null}],{},[linkedDebtRow]),/операциями/);
 assert.throws(()=>assertDebtLinkHistorySafe([{...bill,linkedDebtId:null}],[bill],{},[linkedDebtRow]),/операциями/);
 assert.doesNotThrow(()=>assertDebtLinkHistorySafe([bill],[{...bill,amount:120}],{},[linkedDebtRow]));
});

test('atomic bundle guard rejects changing schedule or marks for mismatch but permits unrelated metadata',()=>{
 assert.throws(()=>assertLinkedAmountBundleSafe([bill],[bill],settings.manualPaidExpenses,{[month]:[]},debt,{},asOfDay),/Суммы/);
 assert.throws(()=>assertLinkedAmountBundleSafe([bill],[{...bill,amount:110}],{}, {},debt,{}),/Суммы/);
 assert.throws(()=>assertLinkedAmountBundleSafe([bill],[bill],{}, {},debt,{currentBalance:380}),/Суммы/);
 assert.doesNotThrow(()=>assertLinkedAmountBundleSafe([bill],[bill],{}, {},debt,{notifyBefore:3}));
});
