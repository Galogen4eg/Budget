import test from 'node:test';
import assert from 'node:assert/strict';
import {mandatoryPaymentStates,mandatoryPaymentTotals,validMandatoryPaymentAmount,cents,isMandatoryScheduleUnknown} from '../utils/budgetFinancialMath.ts';
import {planMandatoryDebtChanges} from '../utils/debtPaymentSync.ts';
import {reserveSelection} from '../utils/reserveSelection.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
const day='2027-01-15',period={monthKey:'2027-01',asOfDay:day},historical={monthKey:'2026-12',asOfDay:day};
const bill={id:'b',name:'Кредит',amount:100,day:1,linkedDebtId:'d',remind:false};
const debt={id:'d',name:'Кредит',monthlyPayment:200,currentBalance:500,linkedExpenseId:'b'};
const other={id:'o',name:'Аренда',amount:100,day:1,remind:false};
const manual={id:'m',name:'Связь',amount:50,day:2,remind:false};
const tx=(id,amount,linkedExpenseId,date='2027-01-10')=>({id,amount,linkedExpenseId,date,type:'expense',category:'debt'});
const totals=(bills,debtRefs,rows,marks=[],p=period)=>mandatoryPaymentTotals(mandatoryPaymentStates(bills,rows,marks,debtRefs,p));
const coherent=x=>{assert.equal(x.planned,x.coveredByOperations+x.coveredByManual+x.outstanding);assert.equal(x.actualPaid,x.coveredByOperations+x.outsidePlan);};
test('mismatch in either direction uses canonical estimated amount 200, actual 150, outstanding 50',()=>{
 for(const [b,d] of [[bill,debt],[{...bill,amount:200},{...debt,monthlyPayment:100}]]){
  const states=mandatoryPaymentStates([b],[tx('part',150,b.id)],[],[d],period);
  assert.equal(states[0].requiredAmount,200);assert.equal(states[0].paidAmount,150);assert.equal(states[0].amountNeeded,50);
  const x=mandatoryPaymentTotals(states);assert.deepEqual(x,{planned:200,actualPaid:150,coveredByOperations:150,coveredByManual:0,outstanding:50,outsidePlan:0,mismatchCount:1,unknownEstimateCount:0});coherent(x);
 }
});
test('invalid paired values fall back only to a valid schedule estimate, both invalid are unknown',()=>{
 for(const [b,d,expected,unknown] of [[{...bill,amount:NaN},debt,200,0],[bill,{...debt,monthlyPayment:NaN},100,0],[{...bill,amount:-1},{...debt,monthlyPayment:0},0,1]]){
  const x=totals([b],[d],[tx('part',150,b.id)]);
  assert.equal(x.planned,expected);assert.equal(x.actualPaid,150);assert.equal(x.outstanding,Math.max(0,expected-150));assert.equal(x.unknownEstimateCount,unknown);coherent(x);
 }
});
test('allocated payment exact, excess not used to cover unrelated obligation; manual acknowledgement never cash',()=>{
 const x=totals([bill,other,manual],[debt],[tx('partial',150,'b'),tx('over',130,'o'),tx('partial-manual',10,'m')],['m','b']);
 assert.deepEqual(x,{planned:350,actualPaid:290,coveredByOperations:260,coveredByManual:40,outstanding:50,outsidePlan:30,mismatchCount:1,unknownEstimateCount:0});coherent(x);
 const y=totals([other],[],[tx('full',101.01,'o')]);assert.equal(y.actualPaid,101.01);assert.equal(y.outsidePlan,1.01);assert.equal(y.outstanding,0);
});
test('current closed debt has no schedule, retains full actual; historical reconstruction keeps applicable estimate',()=>{
 const closed={...debt,currentBalance:0};
 const x=totals([bill],[closed],[tx('over',250,'b')]);assert.deepEqual(x,{planned:0,actualPaid:250,coveredByOperations:0,coveredByManual:0,outstanding:0,outsidePlan:250,mismatchCount:0,unknownEstimateCount:0});coherent(x);
 const y=totals([bill],[closed],[tx('part',150,'b','2026-12-10')],[],historical);
 assert.equal(y.planned,200);assert.equal(y.actualPaid,150);assert.equal(y.outstanding,50);assert.equal(y.mismatchCount,1);coherent(y);
});
test('projection remains actual-only and smart reserve off does not change outstanding obligations',()=>{
 const rows=[tx('actual',150,'b'),tx('future',100,'b','2027-01-20')];
 const base={transactions:rows,monthTransactions:rows,bills:[bill],debts:[debt],categories:[],manuallyPaidIds:[],initialBalance:1000,asOfDay:day,monthKey:period.monthKey,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[]};
 const on=calculateFamilyBudgetProjection(base),off=calculateFamilyBudgetProjection({...base,enableSmartReserve:false});
 assert.equal(on.ledger,850);assert.equal(on.mandatoryReserve,50);assert.equal(off.mandatoryReserve,0);
 assert.deepEqual(mandatoryPaymentTotals(on.monthlyPaymentStates),mandatoryPaymentTotals(off.monthlyPaymentStates));
 assert.equal(mandatoryPaymentTotals(off.monthlyPaymentStates).outstanding,50);
});

test('malformed standalone schedule stays unknown, not a zero plan; allocated fact and legacy reserve arithmetic unchanged',()=>{
 for(const bad of [0,-5,NaN,null,10.001,9007199254740991,Infinity]){
  assert.equal(validMandatoryPaymentAmount(bad),false);
  const b={...other,amount:bad};
  const rows=[tx('paid',25,b.id)];
  const state=mandatoryPaymentStates([b],rows,[],[],period)[0];
  assert.equal(state.scheduleAmountUnknown,true);assert.equal(state.paidAmount,25);
  assert.equal(state.amountNeeded,Math.max(0,cents(bad)-2500)/100);
  const x=mandatoryPaymentTotals([state]);
  assert.deepEqual(x,{planned:0,actualPaid:25,coveredByOperations:0,coveredByManual:0,outstanding:0,outsidePlan:25,mismatchCount:0,unknownEstimateCount:1});
  assert.deepEqual(reserveSelection([{expense:b,...state}],new Set([b.id])),{ids:[],total:0});
  assert.throws(()=>planMandatoryDebtChanges([b.id],[],rows,{mandatoryExpenses:[b],manualPaidExpenses:{}},new Date(2027,0,15,12),true,day),/корректную сумму/);
  const existing={mandatoryExpenses:[b],manualPaidExpenses:{[period.monthKey]:[b.id]}};
  assert.doesNotThrow(()=>planMandatoryDebtChanges([b.id],[],rows,existing,new Date(2027,0,15,12),false,day));
  assert.doesNotThrow(()=>planMandatoryDebtChanges([b.id],[],rows,existing,new Date(2027,0,15,12),true,day));
  const projection=calculateFamilyBudgetProjection({transactions:rows,monthTransactions:rows,bills:[b],debts:[],categories:[],manuallyPaidIds:[],initialBalance:1000,asOfDay:day,monthKey:period.monthKey,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[]});
  assert.equal(projection.ledger,975);assert.equal(projection.mandatoryReserve,state.amountNeeded);
 }
 for(const good of [0.01,100,100.25,1000000000.99])assert.equal(validMandatoryPaymentAmount(good),true);
 const mixed=totals([{...other,amount:10.001},manual],[],[tx('unknown-paid',25,other.id),tx('known-paid',10,manual.id)]);
 assert.equal(mixed.planned,50);assert.equal(mixed.outstanding,40);assert.equal(mixed.actualPaid,35);assert.equal(mixed.coveredByOperations,10);assert.equal(mixed.outsidePlan,25);assert.equal(mixed.unknownEstimateCount,1);coherent(mixed);
 assert.equal(mandatoryPaymentStates([bill],[],[],[{...debt,currentBalance:0}],period)[0].scheduleAmountUnknown,undefined);
});

test('unified wholly unknown schedule predicate distinguishes linked estimates and true closed zero',()=>{
 const b={...bill,amount:0},d={...debt,monthlyPayment:0};
 const unknown=mandatoryPaymentStates([b],[tx('part',150,'b')],[],[d],period)[0];
 assert.equal(unknown.requiredAmount,0);assert.equal(unknown.amountMismatch,true);assert.equal(isMandatoryScheduleUnknown(unknown),true);
 assert.equal(unknown.paidAmount,150);assert.equal(unknown.amountNeeded,0);
 const oneValid=mandatoryPaymentStates([b],[],[],[{...d,monthlyPayment:200}],period)[0];
 assert.equal(oneValid.requiredAmount,200);assert.equal(isMandatoryScheduleUnknown(oneValid),false);
 const closed=mandatoryPaymentStates([b],[],[],[{...d,currentBalance:0}],period)[0];
 assert.equal(closed.requiredAmount,0);assert.equal(closed.noScheduledPayment,true);assert.equal(isMandatoryScheduleUnknown(closed),false);
 const stand=mandatoryPaymentStates([{...other,amount:0}],[],[],[],period)[0];assert.equal(isMandatoryScheduleUnknown(stand),true);
 const ordinary=mandatoryPaymentStates([other],[],[],[],period)[0];assert.equal(isMandatoryScheduleUnknown(ordinary),false);
});
