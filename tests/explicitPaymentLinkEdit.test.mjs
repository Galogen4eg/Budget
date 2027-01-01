import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planExplicitPaymentLinkEdit,assertExplicitLinkSourceUnchanged,assertExplicitLinkCatalogUnchanged,assertOrdinaryEditKeepsExplicitLinks} from '../utils/explicitPaymentLinkEdit.ts';
const person='owner', asOfDay='2027-01-15';
const row={id:'tx',memberId:person,userId:'uid',amount:40,date:'2027-01-05',type:'expense',category:'food',note:'Аренда',rawNote:'Аренда',payee:'Магазин',linkedExpenseId:'rent'};
const rent={id:'rent',name:'Аренда',amount:100,day:5,memberId:person};
const bill={id:'credit',name:'Кредит',amount:120,day:10,memberId:person,linkedDebtId:'debt'};
const debt={id:'debt',name:'Кредит',totalAmount:1000,currentBalance:500,monthlyPayment:120,linkedExpenseId:'credit',memberId:person};
const bills=[rent,bill],debts=[debt];
const plan=(opts={})=>planExplicitPaymentLinkEdit({source:row,targetBillId:'credit',bills,debts,manualPaidExpenses:{},ownerId:person,asOfDay,...opts});
test('existing ordinary→canonical pair→ordinary link plan changes only explicit fields',()=>{
 const original=structuredClone(row),p=plan();
 assert.deepEqual(p.previous,{billId:'rent',label:'Аренда',amount:100,dueDay:5});
 assert.deepEqual(p.next,{billId:'credit',debtId:'debt',label:'Кредит',amount:120,dueDay:10,debtLabel:'Кредит'});
 assert.deepEqual(p.patch,{linkedExpenseId:'credit',linkedDebtId:'debt'});
 const q=plan({source:{...row,...p.patch},targetBillId:'rent'});
 assert.deepEqual(q.patch,{linkedExpenseId:'rent',linkedDebtId:null});
 assert.deepEqual(row,original);
 assert.equal(debt.currentBalance,500);
});
test('unlink explicitly describes prospective matching and does not change note or pretend unpaid; new explicit link confirmation from unbound',()=>{
 const unlink=plan({targetBillId:null});
 assert.deepEqual(unlink.patch,{linkedExpenseId:null,linkedDebtId:null});
 assert.equal(unlink.nextImplicit.billId,'rent');
 const noMatch=plan({source:{...row,note:'еда',rawNote:'еда'},targetBillId:null});
 assert.equal(noMatch.nextImplicit,null);
 const unbound=plan({source:{...row,linkedExpenseId:undefined}});
 assert.equal(unbound.previous,null);assert.equal(unbound.previousImplicit.billId,'rent');
 assert.throws(()=>plan({source:{...row,linkedExpenseId:undefined},targetBillId:null}),/не изменилась/);
});
test('explicit source/target must be valid same-owner, reciprocal or regular and no malformed debt-only/one-way/conflicting/hidden link',()=>{
 for(const bad of [
  {source:{...row,memberId:'other'}},
  {source:{...row,linkedExpenseId:undefined,linkedDebtId:'debt'}},
  {source:{...row,linkedExpenseId:'rent',linkedDebtId:'debt'}},
  {source:{...row,linkedExpenseId:'ghost'}},
  {debts:[{...debt,linkedExpenseId:null}]},
  {bills:[rent,{...bill,linkedDebtId:null}]},
  {bills:[rent,{...bill,memberId:'other'}]},
  {debts:[{...debt,memberId:'other'}]},
  {debts:[{...debt,monthlyPayment:121}]},
  {debts:[{...debt,currentBalance:0}]},
  {bills:[rent,rent,bill]},
  {bills:[rent,{...bill,day:0}]},
  {bills:[rent,{...bill,amount:0}]}
 ])assert.throws(()=>plan(bad));
});
test('manual history/legacy flags and non-expense/transfer/project/goal/future/ambiguous evidence block without writes',()=>{
 for(const bad of [
  {manualPaidExpenses:{'2026-01':['rent']}},
  {manualPaidExpenses:{'2026-12':['credit']}},
  {debts:[{...debt,paidThisMonth:true}]},
  {debts:[{...debt,manualPaymentAdjustment:{month:'2026-01',amount:120,balanceAfter:500}}]},
  ...[{type:'income'},{savingsAccountScope:'shared'},{linkedGoalId:'goal'},{externalSavingsConfirmed:true},{category:'transfer'},{category:'savings'},{projectId:'project'},{date:'2027-01-20'},{amount:0},{amount:1.234},{linkedExpenseId:''}].map(changes=>({source:{...row,...changes}})),
  {targetBillId:null,source:{...row,category:'debts'}},
  {source:{...row,linkedExpenseId:undefined},bills:[...bills,{id:'x',memberId:person,name:'Аренда',amount:99,day:2}]},
  {targetBillId:null,bills:[...bills,{id:'x',memberId:'other',name:'Аренда',amount:99,day:2}]}
 ])assert.throws(()=>plan(bad));
});
test('full source/debt semantic CAS rejects evidence-critical or unrelated changes, ordinary save cannot change links',()=>{
 assert.doesNotThrow(()=>assertExplicitLinkSourceUnchanged(row,{...row,unused:undefined}));
 for(const change of [{amount:50},{date:'2027-01-06'},{note:'другое'},{memberId:'other'},{userId:'other'},{linkedExpenseId:'other'},{linkedDebtId:'debt'},{rawNote:'x'},{category:'debts'}])assert.throws(()=>assertExplicitLinkSourceUnchanged(row,{...row,...change}));
 assert.throws(()=>assertExplicitLinkCatalogUnchanged(debts,[{...debt,name:'new'}]));
 assert.throws(()=>assertExplicitLinkCatalogUnchanged(debts,[...debts,{...debt,id:'new'}]));
 assert.throws(()=>assertOrdinaryEditKeepsExplicitLinks(row,{linkedExpenseId:undefined}));
 assert.throws(()=>assertOrdinaryEditKeepsExplicitLinks({...row,linkedExpenseId:undefined},{linkedExpenseId:'credit'}));
 assert.doesNotThrow(()=>assertOrdinaryEditKeepsExplicitLinks(row,{linkedExpenseId:'rent'}));
});
test('transaction-only server mutation rereads authority before update and UI requires separate confirmation',()=>{
 const source=readFileSync(new URL('../utils/db.ts',import.meta.url),'utf8').split('export async function commitExplicitPaymentLinkEdit')[1].split('export const saveTransactionWithGoal')[0];
 for(const pattern of [/getDocsFromServer\(readable\)/,/transaction.get\(familyRef\)/,/transaction.get\(memberRef\)/,/transaction.get\(configRef\)/,/transaction.get\(sourceRef\)/,/assertMandatoryPaymentUnchanged\(expectedSettings,storedBills,history\)/,/assertExplicitLinkCatalogUnchanged\(expectedDebts,actualDebts\)/,/assertExplicitLinkSourceUnchanged\(source,current\)/,/planExplicitPaymentLinkEdit\(/])assert.match(source,pattern);
 assert.match(source,/transaction.update\(sourceRef,\{linkedExpenseId:verified.patch.linkedExpenseId\?\?deleteField\(\),linkedDebtId:verified.patch.linkedDebtId\?\?deleteField\(\)\}\)/);
 assert.equal((source.match(/transaction.update\(/g)||[]).length,1);
 assert.doesNotMatch(source,/transaction\.(set|delete)\(/);
 const modal=readFileSync(new URL('../components/AddTransactionModal.tsx',import.meta.url),'utf8');
 assert.match(modal,/Подтвердите изменение явной связи/);assert.match(modal,/onCommitExplicitLink\(linkReview\)/);assert.match(modal,/Без явной связи/);assert.match(modal,/не меняются/);
 const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
 assert.match(app,/!settings.privacyMode&&!personalDisplayOnly&&financialDataStatus==='ready'/);
 assert.match(app,/assertOrdinaryEditKeepsExplicitLinks\(editing,transaction\)/);
});

test('disabled link control explains unavailable scope; linked type change has explicit validation before mutation',()=>{
 const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),modal=readFileSync(new URL('../components/AddTransactionModal.tsx',import.meta.url),'utf8');
 assert.match(app,/explicitLinkUnavailableReason=canEditExplicitPaymentLink\?undefined/);
 assert.match(modal,/initialTransaction&&!onPrepareExplicitLink&&<p/);
 assert.match(modal,/next!==initialTransaction.type\)\{setValidationError\('Сначала снимите явную связь/);
 assert.ok(modal.indexOf("setValidationError('Сначала снимите явную связь",modal.indexOf('const handleSave'))<modal.indexOf("mutationPending.current=true",modal.indexOf('const handleSave')));
});
