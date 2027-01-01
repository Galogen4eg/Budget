import test from 'node:test';
import assert from 'node:assert/strict';
import {allocatePaymentEvidence,mandatoryPaymentStates} from '../utils/budgetFinancialMath.ts';
import {computeDebtMonthPaymentStatus,planMandatoryDebtChanges,buildDebtMonthlyEvidence} from '../utils/debtPaymentSync.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
const month=new Date(2027,0,1,12),today='2027-01-15';
const a={id:'a',name:'Кредит А',amount:100,day:10,linkedDebtId:'da',keywords:['общий кредит']};
const b={id:'b',name:'Кредит Б',amount:100,day:10,linkedDebtId:'db',keywords:['общий кредит']};
const da={id:'da',name:'Кредит А',totalAmount:1000,currentBalance:500,monthlyPayment:100,linkedExpenseId:'a'};
const db={id:'db',name:'Кредит Б',totalAmount:1000,currentBalance:500,monthlyPayment:100,linkedExpenseId:'b'};
const bills=[a,b],debts=[da,db],settings={mandatoryExpenses:bills,manualPaidExpenses:{}};
const tx=(extra={})=>({id:'t',type:'expense',amount:100,date:'2027-01-05',memberId:'member-a',category:'food',note:'',...extra});
const state=(bill,debt,rows,opts={})=>computeDebtMonthPaymentStatus(debt,bill,rows,settings,month,{bills,debts,asOfDay:today,...opts});
const alloc=(rows,opts={})=>allocatePaymentEvidence({bills,debts,transactions:rows,...opts});
test('ambiguous unlinked keyword does not pay two bills or debts; both surfaces read one allocator',()=>{
 const rows=[tx({note:'общий кредит'})],p=alloc(rows);assert.equal(p.byBill.get('a').paidKopecks,0);assert.equal(p.byDebt.get('db').paidKopecks,0);assert.equal(p.issues[0].reason,'ambiguous');
 const m=mandatoryPaymentStates(bills,rows,[],debts);assert.deepEqual(m.map(x=>[x.paidAmount,x.amountNeeded,x.matchingIssue]),[[0,100,true],[0,100,true]]);
 assert.equal(state(a,da,rows).isPaid,false);assert.equal(state(b,db,rows).isPaid,false);assert.equal(state(a,da,rows).evidenceIssue,true);
});
test('same valid linked pair credit once, explicit debt-only forward/reverse and direct bill-only',()=>{
 for(const row of [tx({linkedDebtId:'da'}),tx({linkedExpenseId:'a'}),tx({linkedDebtId:'da',linkedExpenseId:'a'})]){
  const p=alloc([row]);assert.equal(p.byBill.get('a').paidKopecks,10000);assert.equal(p.byDebt.get('da').paidKopecks,10000);assert.equal(p.byBill.get('b').paidKopecks,0);assert.equal(state(a,da,[row]).isPaid,true);
 }
 const reverse={...a,linkedDebtId:undefined};const p=alloc([tx({linkedExpenseId:'a'})],{bills:[reverse,b]});assert.equal(p.byDebt.get('da').paidKopecks,10000);
 const forward={...da,linkedExpenseId:undefined};assert.equal(alloc([tx({linkedDebtId:'da'})],{debts:[forward,db]}).byBill.get('a').paidKopecks,10000);
});
test('contradictory or dangling explicit reference never falls back to another target',()=>{
 for(const row of [tx({linkedExpenseId:'a',linkedDebtId:'db'}),tx({linkedExpenseId:'unknown',linkedDebtId:'da'}),tx({linkedExpenseId:'a',linkedDebtId:'unknown'})]){
  const p=alloc([row]);assert.ok(p.issues.length>0);assert.equal(p.byBill.get('a').paidKopecks,0);assert.equal(p.byDebt.get('da').paidKopecks,0);assert.equal(p.byDebt.get('db').paidKopecks,0);
 }
});
test('broken catalog link or competing reverse cannot silently credit another group',()=>{
 const broken={...a,linkedDebtId:'not-present'},p=alloc([tx({note:'общий кредит'})],{bills:[broken,b]});assert.equal(p.byBill.get('b').paidKopecks,0);assert.equal(p.byBill.get('a').issue,true);
 const conflict=alloc([tx({linkedExpenseId:'a'})],{debts:[da,{...db,linkedExpenseId:'a'}]});assert.equal(conflict.byBill.get('a').paidKopecks,0);
});
test('standalone debt with explicit id or debt category/name stays separate from a standalone bill',()=>{
 const direct={id:'d',name:'Самостоятельный кредит',monthlyPayment:100};const generic={id:'rent',name:'Платёж за аренду',amount:100};
 let p=alloc([tx({linkedDebtId:'d'})],{bills:[generic],debts:[direct]});assert.equal(p.byDebt.get('d').paidKopecks,10000);assert.equal(p.byBill.get('rent').paidKopecks,0);
 p=alloc([tx({category:'debts',note:direct.name})],{bills:[generic],debts:[direct]});assert.equal(p.byDebt.get('d').paidKopecks,10000);
 p=alloc([tx({category:'food',note:direct.name})],{bills:[generic],debts:[direct]});assert.equal(p.byDebt.get('d').paidKopecks,0);
 p=alloc([tx({category:'debts',note:direct.name})],{bills:[{...generic,keywords:['кредит']}],debts:[direct]});assert.equal(p.byDebt.get('d').paidKopecks,0);assert.equal(p.byBill.get('rent').paidKopecks,0);
});
test('income and internal account transfer are never payment evidence; conflicting transfer locks action',()=>{
 const rows=[tx({id:'a-income',type:'income',linkedDebtId:'da'}),tx({id:'transfer',savingsAccountScope:'shared',linkedDebtId:'da'})];const p=alloc(rows);
 assert.equal(p.byDebt.get('da').paidKopecks,0);assert.equal(p.byBill.get('a').paidKopecks,0);assert.equal(p.byDebt.get('da').issue,true);
});
test('identical repeated transaction ID counted once; conflicting duplicate id allocated nowhere',()=>{
 let row=tx({linkedDebtId:'da'});assert.equal(alloc([row,{...row}]).byBill.get('a').paidKopecks,10000);
 const p=alloc([row,{...row,linkedDebtId:'db'}]);assert.equal(p.byBill.get('a').paidKopecks,0);assert.equal(p.byDebt.get('db').paidKopecks,0);assert.ok(p.issues.some(x=>x.reason==='duplicate_id'));
});
test('actual date and one cached month allocation: future amount not paid, principal remains guarded',()=>{
 const rows=[tx({id:'actual',amount:40,linkedExpenseId:'a'}),tx({id:'future',amount:60,linkedExpenseId:'a',date:'2027-01-20'})];
 const prepared=buildDebtMonthlyEvidence(bills,debts,rows,'2027-01',today);let d=state(a,da,rows,{monthlyEvidence:prepared});assert.equal(d.paidAmount,40);assert.equal(d.remainingAmount,60);assert.equal(d.evidenceIssue,true);
 const p=calculateFamilyBudgetProjection({transactions:rows,monthTransactions:rows,bills,debts,categories:[],manuallyPaidIds:[],initialBalance:1000,asOfDay:today,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[]});assert.equal(p.mandatoryReserve,160);assert.equal(p.ledger,960);
 d=state(a,da,rows,{asOfDay:'2027-01-20'});assert.equal(d.paidAmount,100);assert.equal(d.isPaid,true);
});
test('ambiguous current evidence and scheduled linked expense cannot trigger principal mutation',()=>{
 const now=new Date(),date=now.toISOString(),rows=[tx({date,note:'общий кредит'})];assert.throws(()=>planMandatoryDebtChanges(['a'],debts,rows,settings,now,true),/назначение|дату операции/);
 // Standalone manual mark remains exact and undo is existing protected path.
 const plan=planMandatoryDebtChanges(['a'],debts,[],settings,now,true);assert.equal(plan.debtChanges[0].changes.currentBalance,400);assert.equal(da.currentBalance,500);
});
test('manual acknowledgment creates no fictitious transaction amount; inconsistent legacy linked flag is not an authoritative paid bill',()=>{
 const marked={...settings,manualPaidExpenses:{'2027-01':['a']}};const paid=computeDebtMonthPaymentStatus(da,a,[],marked,month,{bills,debts,asOfDay:today});assert.equal(paid.isPaid,true);assert.equal(paid.paidAmount,0);
 const legacy={...da,paidThisMonth:true};const unresolved=computeDebtMonthPaymentStatus(legacy,a,[],settings,month,{bills,debts:[legacy,db],asOfDay:today});assert.equal(unresolved.isPaid,false);assert.equal(unresolved.evidenceIssue,true);
});

test('prepared evidence from older array cannot override a new recorded payment',()=>{
 const prepared=buildDebtMonthlyEvidence(bills,debts,[],'2027-01',today);
 const d=state(a,da,[tx({linkedDebtId:'da'})],{monthlyEvidence:prepared});assert.equal(d.isPaid,true);assert.equal(d.paidAmount,100);
});
test('legacy flag can be explicitly synchronized to the bill without a second principal deduction',()=>{
 const now=new Date(),marked={...da,paidThisMonth:true};const r=planMandatoryDebtChanges(['a'],[marked,db],[],settings,now,true);assert.deepEqual(r.debtChanges[0].changes,{});
});
