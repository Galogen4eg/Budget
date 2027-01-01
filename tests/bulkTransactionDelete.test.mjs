import test from 'node:test';
import assert from 'node:assert/strict';
import {planPeriodDeletion,planDuplicateDeletion,assertBulkDeletePlan,assertBulkDeleteRows,assertBulkDeleteScope,duplicateReviewRows,bulkDeleteOwnerIds} from '../utils/bulkTransactionDelete.ts';
const scope={familyId:'f',uid:'u',actorMemberId:'a',policy:'family',displayScope:'all'};
const row=(id,changes={})=>({id,memberId:'a',userId:'u',date:'2027-01-01',amount:100,category:'food',type:'expense',note:'Merchant',rawNote:'Bank Merchant',bankMeta:{proof:true},...changes});
const group=items=>[{key:items[0].id,items}];
test('period confirmation freezes selected raw fingerprints and exact range, excludes newly matching rows and malformed dates',()=>{
 const rows=[row('a'),row('b',{date:'2027-01-01T10:00:00'}),row('c',{date:null}),row('d',{date:'2027-01-02'})];
 const plan=planPeriodDeletion(rows,'2027-01-01','2027-01-01',scope);
 rows.push(row('new'));
 assert.deepEqual(plan.selected,['a']);assert.equal(Object.isFrozen(plan.records[0]),true);
 assert.doesNotThrow(()=>assertBulkDeleteRows(plan,[rows[0]]));
 for(const changed of [{amount:200},{bankMeta:{proof:false}},{memberId:'b'},{linkedGoalId:'g'},{date:'2027-01-02'}])assert.throws(()=>assertBulkDeleteRows(plan,[{...rows[0],...changed}]),/История изменилась/);
 assert.throws(()=>assertBulkDeleteRows(plan,[]),/История изменилась/);
 assert.throws(()=>assertBulkDeleteRows(plan,[rows[0],rows[4]]),/История изменилась/);
});
test('bulk blocks all stored financial links and malformed protected indicators, no text-based mandatory inference',()=>{
 for(const patch of [{linkedGoalId:'g'},{linkedExpenseId:'bill'},{linkedDebtId:'debt'},{savingsAccountScope:'personal'},{savingsAccountScope:''},{externalSavingsConfirmed:true},{externalSavingsConfirmed:'bad'},{linkedExpenseId:false},{category:'transfer'},{category:'savings'},{note:'В копилку'}])assert.throws(()=>planPeriodDeletion([row('a',patch)],'2027-01-01','2027-01-01',scope),/связанные платежи или переводы/);
 assert.doesNotThrow(()=>planPeriodDeletion([row('a',{note:'Коммунальный платёж без явной связи'})],'2027-01-01','2027-01-01',scope));
 assert.doesNotThrow(()=>planPeriodDeletion([row('a',{amount:-100,type:'legacy'})],'2027-01-01','2027-01-01',scope));
 assert.equal(duplicateReviewRows([row('a',{amount:-100}),row('b',{date:null}),row('c',{type:'legacy'}),row('d')]).length,1);
});
test('duplicates retain unchanged directly matching witness and original anchor, never delete an entire or transitive-only group',()=>{
 const a=row('a'),b=row('b'),c=row('c');
 const valid=planDuplicateDeletion([a,b,c],group([a,b,c]),['a','b'],scope);
 assert.deepEqual(valid.selected,['a','b']);assert.deepEqual(valid.relations,[{selectedId:'a',witnessId:'c',anchorId:'a'},{selectedId:'b',witnessId:'c',anchorId:'a'}]);
 assert.doesNotThrow(()=>assertBulkDeleteRows(valid,[a,b,c]));
 assert.throws(()=>assertBulkDeleteRows(valid,[a,b,{...c,rawNote:'changed'}]),/История изменилась/);
 assert.throws(()=>assertBulkDeleteRows(valid,[a,b]),/История изменилась/);
 assert.throws(()=>planDuplicateDeletion([a,b],group([a,b]),['a','b'],scope),/должен остаться/);
 assert.throws(()=>planDuplicateDeletion([a,b],group([a,b]),['a'],scope,['a_b']),/должен остаться/);
 const anchor=row('anchor',{note:'one',rawNote:'two'}),left=row('left',{note:'one',rawNote:'x'}),right=row('right',{note:'y',rawNote:'two'});
 assert.throws(()=>planDuplicateDeletion([anchor,left,right],group([anchor,left,right]),['anchor','left'],scope),/должен остаться/);
 assert.doesNotThrow(()=>planDuplicateDeletion([anchor,left,right],group([anchor,left,right]),['left','right'],scope));
});
test('scope binds active actor and real member profiles, private period denied, own private duplicate allowed',()=>{
 const a=row('a'),b=row('b',{memberId:'b',userId:'v'});
 const joint=planPeriodDeletion([a,b],'2027-01-01','2027-01-01',scope);
 const family={members:['u','v'],budgetPolicy:'family'},profiles=new Map([['a',{userId:'u'}],['b',{userId:'v'}]]);
 assert.deepEqual(bulkDeleteOwnerIds(joint),['a','b']);
 assert.doesNotThrow(()=>assertBulkDeleteScope(joint,'u',family,profiles));
 assert.throws(()=>assertBulkDeleteScope(joint,'v',family,profiles),/Профиль или режим/);
 assert.throws(()=>assertBulkDeleteScope(joint,'u',{...family,budgetPolicy:'personal'},profiles),/Профиль или режим/);
 assert.throws(()=>assertBulkDeleteScope(joint,'u',family,new Map([['a',{userId:'u'}]])),/Профиль или режим/);
 const own={...scope,policy:'personal',displayScope:'own'};
 assert.throws(()=>planPeriodDeletion([a],'2027-01-01','2027-01-01',own),/Профиль или режим/);
 assert.doesNotThrow(()=>planDuplicateDeletion([a,row('same')],group([a,row('same')]),['a'],own));
 assert.throws(()=>planDuplicateDeletion([b,{...b,id:'peer'}],group([b,{...b,id:'peer'}]),['b'],own),/Профиль или режим/);
});
test('limits are 450 writes and 500 total reads incl family and member profiles, no partial chunks',()=>{
 const make=n=>Array.from({length:n},(_,i)=>row('x'+i));
 assert.equal(planPeriodDeletion(make(450),'2027-01-01','2027-01-01',scope).selected.length,450);
 assert.throws(()=>planPeriodDeletion(make(451),'2027-01-01','2027-01-01',scope),/Слишком большой выбор/);
 assert.throws(()=>planPeriodDeletion(make(300).map((r,i)=>({...r,memberId:'member'+i})),'2027-01-01','2027-01-01',scope),/Слишком большой выбор/);
 const pairs=Array.from({length:250},(_,i)=>[row('x'+i,{note:'n'+i,rawNote:'r'+i}),row('y'+i,{note:'n'+i,rawNote:'r'+i})]);
 assert.throws(()=>planDuplicateDeletion(pairs.flat(),pairs.flatMap(group),pairs.map(r=>r[0].id),scope),/Слишком большой выбор/);
});
