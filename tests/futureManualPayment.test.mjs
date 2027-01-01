import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {assertNoNewFutureManualMarks,isFuturePaymentMonth,FUTURE_MANUAL_PAYMENT} from '../utils/manualPaymentPeriod.ts';
import {planLinkedDebtPaymentChange,planMandatoryDebtChanges} from '../utils/debtPaymentSync.ts';
import {assertLinkedAmountBundleSafe,assertFutureManualRemovalSafe} from '../utils/debtEdit.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
const day='2027-01-15',future='2027-02',futureDate=new Date(2027,1,1,12),priorDate=new Date(2026,11,1,12),currentDate=new Date(2027,0,15,12);
const bill={id:'b',name:'Кредит',amount:200,day:10,linkedDebtId:'d',remind:false};
const regular={id:'u',name:'Связь',amount:100,day:12,remind:false};
const debt={id:'d',name:'Кредит',monthlyPayment:200,totalAmount:1000,currentBalance:1000,linkedExpenseId:'b'};
const mismatch={...debt,monthlyPayment:250};
const empty={mandatoryExpenses:[bill,regular],manualPaidExpenses:{}};
const existing={...empty,manualPaidExpenses:{[future]:['b'],'2026-12':['u']}};
test('future mark additions rejected against stored history, unchanged/removal and earlier/current patch allowed',()=>{
 assert.throws(()=>assertNoNewFutureManualMarks({}, {[future]:['b']},day),e=>e.message===FUTURE_MANUAL_PAYMENT);
 assert.throws(()=>assertNoNewFutureManualMarks(existing.manualPaidExpenses,{[future]:['b','u']},day),e=>e.message===FUTURE_MANUAL_PAYMENT);
 assert.doesNotThrow(()=>assertNoNewFutureManualMarks(existing.manualPaidExpenses,{[future]:['b']},day));
 assert.doesNotThrow(()=>assertNoNewFutureManualMarks(existing.manualPaidExpenses,{[future]:[]},day));
 assert.doesNotThrow(()=>assertNoNewFutureManualMarks(existing.manualPaidExpenses,{'2026-12':['b'],'2027-01':['u']},day));
 assert.doesNotThrow(()=>assertNoNewFutureManualMarks(existing.manualPaidExpenses,{},day));
 assert.throws(()=>assertNoNewFutureManualMarks({}, {'2027-13':['b']},day),/Некорректная история/);
 assert.throws(()=>assertNoNewFutureManualMarks({}, {[future]:['b']},'2027-02-31'),/Дата учёта/);
 assert.doesNotThrow(()=>assertNoNewFutureManualMarks({}, {[future]:['b']},'2027-02-01'));
});
test('planner rejects future for standalone, linked, mixed and direct editor, allows historical and current',()=>{
 for(const ids of [['u'],['b'],['b','u']])assert.throws(()=>planMandatoryDebtChanges(ids,[debt],[],empty,futureDate,true,day),e=>e.message===FUTURE_MANUAL_PAYMENT);
 assert.throws(()=>planLinkedDebtPaymentChange(debt,bill,[],empty,futureDate,true,{bills:[bill],debts:[debt],asOfDay:day}),e=>e.message===FUTURE_MANUAL_PAYMENT);
 assert.deepEqual(planMandatoryDebtChanges(['b'],[debt],[],empty,priorDate,true,day).debtChanges[0].changes,{});
 assert.deepEqual(planMandatoryDebtChanges(['u'],[debt],[],empty,currentDate,true,day).debtChanges,[]);
 assert.equal(planMandatoryDebtChanges(['b'],[debt],[],empty,currentDate,true,day).debtChanges[0].changes.currentBalance,800);
});
test('legacy future mark can remain or be removed without touching debt, even mismatched',()=>{
 const ctx={bills:[bill],debts:[debt],asOfDay:day};
 assert.deepEqual(planLinkedDebtPaymentChange(debt,bill,[],existing,futureDate,true,ctx).changes,{});
 assert.deepEqual(planMandatoryDebtChanges(['b'],[debt],[],existing,futureDate,false,day).debtChanges[0].changes,{});
 assert.deepEqual(planMandatoryDebtChanges(['b'],[mismatch],[],existing,futureDate,false,day).debtChanges[0].changes,{});
 assert.doesNotThrow(()=>assertLinkedAmountBundleSafe([bill],[bill],existing.manualPaidExpenses,{[future]:[]},mismatch,{},day));
 assert.throws(()=>assertLinkedAmountBundleSafe([bill],[bill],existing.manualPaidExpenses,{[future]:[]},mismatch,{currentBalance:1200},day),/Суммы/);
 assert.throws(()=>assertLinkedAmountBundleSafe([bill],[{...bill,day:30}],existing.manualPaidExpenses,{[future]:[]},mismatch,{},day),/изменились/);
 assert.throws(()=>assertLinkedAmountBundleSafe([bill],[bill],existing.manualPaidExpenses,{[future]:[]},mismatch,{},'2027-02-01'),/Суммы/);
 assert.deepEqual(existing.manualPaidExpenses,{[future]:['b'],'2026-12':['u']});assert.equal(mismatch.currentBalance,1000);
});
test('actual dated advance remains a ledger fact; future booked row is not actual',()=>{
 const rows=[{id:'advance',type:'expense',amount:200,date:'2027-01-15',linkedExpenseId:'b'}, {id:'booked',type:'expense',amount:200,date:'2027-02-02',linkedExpenseId:'b'}];
 const base={transactions:rows,bills:[bill],debts:[debt],categories:[],manuallyPaidIds:[],initialBalance:1000,asOfDay:day,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[]};
 const current=calculateFamilyBudgetProjection({...base,monthTransactions:[rows[0]],monthKey:'2027-01'});
 const next=calculateFamilyBudgetProjection({...base,monthTransactions:[rows[1]],monthKey:future});
 assert.equal(current.ledger,800);assert.equal(current.monthlyPaymentStates[0].paidAmount,200);assert.equal(current.mandatoryReserve,0);
 assert.equal(next.ledger,800);assert.equal(next.monthlyPaymentStates[0].paidAmount,0);assert.equal(next.mandatoryReserve,200);
 assert.equal(rows[1].date,'2027-02-02');assert.equal(debt.currentBalance,1000);
});
test('month boundary UTC, Moscow, Los Angeles follows local calendar day',()=>{
 const script=`import {budgetTransactionDay} from '${new URL('../utils/budgetFinancialMath.ts',import.meta.url).href}';import {isFuturePaymentMonth} from '${new URL('../utils/manualPaymentPeriod.ts',import.meta.url).href}'; const d=budgetTransactionDay('2027-02-01T00:30:00Z');console.log(JSON.stringify([d,isFuturePaymentMonth('2027-02',d)]));`;
 for(const [zone,expected] of [['UTC',['2027-02-01',false]],['Europe/Moscow',['2027-02-01',false]],['America/Los_Angeles',['2027-01-31',true]]]){
  const result=execFileSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{env:{...process.env,TZ:zone},encoding:'utf8'});assert.deepEqual(JSON.parse(result.trim()),expected);
 }
 assert.equal(isFuturePaymentMonth('2027-02','2027-01-31'),true);
});
test('both server bundles compare authoritative history before writing and demo fallback checks stored state',()=>{
 const db=readFileSync(new URL('../utils/db.ts',import.meta.url),'utf8');
 const shared=db.slice(db.indexOf('export const commitMandatoryPaymentBundle'),db.indexOf('export async function commitDebtEdit'));
 const personal=db.slice(db.indexOf('export async function commitPersonalMandatoryPaymentBundle'),db.indexOf('export function subscribeToPersonalCollection'));
 assert.match(shared,/assertNoNewFutureManualMarks\(config.data\(\)\?\.manualPaidExpenses,changes.manualPaidExpenses,asOfDay\)/);
 assert.ok(shared.indexOf('assertNoNewFutureManualMarks')<shared.indexOf('transaction.set'));
 assert.match(personal,/assertNoNewFutureManualMarks\(config.data\(\)\?\.personalManualPaidExpenses,paid,asOfDay\)/);
 assert.ok(personal.indexOf('assertNoNewFutureManualMarks')<personal.indexOf('tx.set'));
 const provider=readFileSync(new URL('../contexts/DataContext.tsx',import.meta.url),'utf8');
 assert.match(provider,/assertNoNewFutureManualMarks\(current.manualPaidExpenses,changes.manualPaidExpenses,asOfDay\)/);
});

test('unconditional future removal protection allows unrelated updates, not edits to the affected linked pair',()=>{
 const next={[future]:[]};
 assert.doesNotThrow(()=>assertFutureManualRemovalSafe([bill,regular],[bill,{...regular,day:25}],existing.manualPaidExpenses,next,[{stored:mismatch,changes:{}}],day));
 assert.throws(()=>assertFutureManualRemovalSafe([bill],[bill],existing.manualPaidExpenses,next,[{stored:mismatch,changes:{currentBalance:400}}],day),/отдельно от изменения долга/);
 assert.throws(()=>assertFutureManualRemovalSafe([bill],[bill],existing.manualPaidExpenses,next,[{stored:debt,changes:{currentBalance:900}}],day),/отдельно от изменения долга/);
 assert.throws(()=>assertFutureManualRemovalSafe([bill],[{...bill,day:5}],existing.manualPaidExpenses,next,[],day),/изменились/);
 assert.throws(()=>assertFutureManualRemovalSafe([bill],[],existing.manualPaidExpenses,next,[],day),/отдельно от изменения платежа/);
 assert.throws(()=>assertFutureManualRemovalSafe([{...bill,linkedDebtId:undefined}],[{...bill,linkedDebtId:undefined}],existing.manualPaidExpenses,next,[{stored:debt,changes:{linkedExpenseId:null}}],day),/отдельно от изменения долга/);
 assert.doesNotThrow(()=>assertFutureManualRemovalSafe([bill],[{...bill,day:5}],existing.manualPaidExpenses,{},[],day));
 assert.throws(()=>assertFutureManualRemovalSafe([bill],[{...bill,day:5}],existing.manualPaidExpenses,{},[],day,true),/изменились/);
 assert.doesNotThrow(()=>assertFutureManualRemovalSafe([bill],[bill],existing.manualPaidExpenses,{},[],day,true));
 assert.doesNotThrow(()=>assertFutureManualRemovalSafe([],[],existing.manualPaidExpenses,next,[],day));
 assert.throws(()=>assertNoNewFutureManualMarks({},null,day),/Некорректная история/);
 assert.throws(()=>assertNoNewFutureManualMarks({[future]:'b'},{[future]:['b']},day),/Некорректная история/);
});
test('generic settings wrappers route only explicit history through authoritative transaction and direct bundles enforce safe removal unconditionally',()=>{
 const db=readFileSync(new URL('../utils/db.ts',import.meta.url),'utf8');
 const generic=db.slice(db.indexOf('const historyFields='),db.indexOf('export async function saveCategoryLimit'));
 assert.match(generic,/historyFields=\['manualPaidExpenses','personalManualPaidExpenses'\]/);
 assert.match(generic,/assertNoNewFutureManualMarks\(old,patch,asOfDay\)/);
 assert.match(generic,/assertFutureManualRemovalSafe\(bills,next,old,patch,\[\],asOfDay,true\)/);
 assert.match(generic,/runTransaction\(db,async t=>\{[\s\S]+t.get\(ref\)[\s\S]+assertSettingsHistoryPatch\(snapshots\[i\].data\(\)/);
 assert.equal((generic.match(/if\(hasHistorySettings\(sharedPart\)\|\|hasHistorySettings\(userPart\)\)/g)||[]).length,2);
 for(const [start,end] of [['export const commitMandatoryPaymentBundle','export async function commitDebtEdit'],['export async function commitPersonalMandatoryPaymentBundle','export function subscribeToPersonalCollection']]){
  const body=db.slice(db.indexOf(start),db.indexOf(end));
  assert.match(body,/\n    assertFutureManualRemovalSafe\(/);
  assert.ok(body.indexOf('assertFutureManualRemovalSafe')<body.indexOf(start.includes('Personal')?'tx.set':'transaction.set'));
 }
});
