import test from 'node:test';
import assert from 'node:assert/strict';
import {planAlfaStatementReconcile,validateReconcileChoices,reconcileMetadata,reconcileDelta} from '../utils/alfaStatementReconcile.ts';
import {readFileSync} from 'node:fs';
const id=n=>'alfa_'+n.toString(16).padStart(40,'0');
const row=(n,rawNote,patch={})=>({id:id(n),date:'2026-12-02T21:00:00.000Z',memberId:'member',type:'expense',amount:123.45,note:'Shop',category:'food',rawNote,...patch});
const keep=row(1,'City\\SHOP NAME EXAMPLE');
const extra=row(2,'City/SHOP NAME EXAMPLE',{note:'Edited',category:'other',payee:'Shop'});
const plan=(bank,saved)=>planAlfaStatementReconcile(bank,saved,'member');
test('exact bank ID retained and unmatched cross-format row offered without changing data',()=>{
 const p=plan([keep],[keep,extra]);assert.equal(p.exactCount,1);assert.equal(p.pairs.length,1);
 assert.equal(p.pairs[0].retain.id,keep.id);assert.equal(p.pairs[0].duplicate.id,extra.id);assert.equal(p.pairs[0].metadataDiff,true);
 const choice={pair:p.pairs[0],metadata:'duplicate'};
 assert.deepEqual(reconcileMetadata(choice),{category:'other',note:'Edited',payee:'Shop'});
 assert.deepEqual(reconcileMetadata({...choice,metadata:'retain'}),{});
 assert.equal(reconcileDelta([choice]),123.45);
 validateReconcileChoices([choice],p);
});
test('three identical genuine transfers and repeated exact purchases survive',()=>{
 const transfers=[3,4,5].map(n=>row(n,'Transfer',{type:'income',amount:10000}));
 const p=plan([keep,...transfers],[keep,extra,...transfers]);assert.equal(p.exactCount,4);assert.equal(p.pairs.length,1);
 assert.equal(plan([keep,extra],[keep,extra]).pairs.length,0);
 assert.equal(plan([keep,row(3,keep.rawNote)],[keep,extra,row(3,keep.rawNote)]).pairs.length,0);
});
test('missing exact ID, unrelated, linked and other-member rows never offered',()=>{
 assert.equal(plan([keep],[extra]).pairs.length,0);
 for(const patch of [{memberId:'other'},{amount:123.46},{rawNote:'Other/SHOP NAME EXAMPLE'},{linkedDebtId:'debt'},{linkedExpenseId:'bill'},{linkedGoalId:'goal'},{projectId:'p'},{category:'savings'},{externalSavingsConfirmed:true},{unknown:'x'}]){
  assert.equal(plan([keep],[keep,{...extra,...patch}]).pairs.length,0);
 }
 assert.equal(plan([keep],[keep,extra,row(3,extra.rawNote)]).pairs.length,0);
});
test('stale preview and repeated choice rejected, repeated cleanup finds nothing',()=>{
 const p=plan([keep],[keep,extra]),choice={pair:p.pairs[0],metadata:'retain'};
 assert.throws(()=>validateReconcileChoices([choice],plan([keep],[keep,{...extra,note:'Changed'}])));
 assert.throws(()=>validateReconcileChoices([choice,choice],p));
 assert.equal(plan([keep],[keep]).pairs.length,0);
});
test('store uses live reads, atomic transaction and server verification; UI explicitly confirms',()=>{
 const store=readFileSync(new URL('../utils/alfaStatementReconcileStore.ts',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../components/AlfaReconcilePanel.tsx',import.meta.url),'utf8');
 assert.match(store,/getDocsFromServer/);assert.match(store,/await runTransaction/);
 assert.ok(store.indexOf('const records=await Promise.all')<store.indexOf('tx.delete(removeRef)'));
 assert.match(store,/const verified=await readAlfaReconcileRows/);
 assert.match(ui,/if\(!confirm\)\{setConfirm\(true\);return;\}/);
 assert.match(ui,/Подтверждаю, что выписка полная/);
});
