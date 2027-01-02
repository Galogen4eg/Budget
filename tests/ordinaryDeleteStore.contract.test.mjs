import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {captureTransactionEditSnapshot,STALE_TRANSACTION_EDIT,TRANSACTION_EDIT_SCOPE_CHANGED} from '../utils/transactionEditMutation.ts';

// Exercise the exact guarded write with a deterministic transactional adapter.
// Production rules + two independently authenticated clients are covered in transactionCrudBrowser.mjs.
const raw=readFileSync(new URL('../utils/db.ts',import.meta.url),'utf8');
const start=raw.indexOf('export const deleteTransactionWithGoal =');assert.notEqual(start,-1);
const body=raw.slice(start,raw.indexOf('\n};',start)+3);
const uri=name=>new URL('../utils/'+name+'.ts',import.meta.url).href;
const src=`
import {captureTransactionEditSnapshot,assertTransactionEditScope,TRANSACTION_EDIT_SCOPE_CHANGED,TRANSACTION_EDIT_OWNER_UNAVAILABLE,STALE_TRANSACTION_EDIT} from '${uri('transactionEditMutation')}';
import {isGoalSavingsTransfer,savingsContributionKopecks,nextSavingsGoalAmount} from '${uri('transactionSavingsConsistency')}';
const db={};export const auth={currentUser:{uid:'u'}};
export const rows=new Map();let writes=0,readHook=null;
export const reset=init=>{rows.clear();for(const [k,v] of Object.entries(init))rows.set(k,structuredClone(v));auth.currentUser={uid:'u'};writes=0;readHook=null;};
export const count=()=>writes;export const onRead=fn=>readHook=fn;
const doc=(_db,...parts)=>parts.join('/');
const runTransaction=async(_db,f)=>{
 const updates=[],tx={
 get:async k=>{readHook?.(k);const d=structuredClone(rows.get(k));return {id:k.split('/').at(-1),exists:()=>d!==undefined,data:()=>d};},
 delete:k=>updates.push(()=>rows.delete(k)),update:(k,v)=>updates.push(()=>rows.set(k,{...rows.get(k),...v}))};
 const result=await f(tx);for(const w of updates){w();writes++;}return result;
};`+body;
const store=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const f='families/f',p=f+'/transactions/one',g=f+'/goals/goal';
const fam={members:['u','v'],budgetPolicy:'family'};
const row={id:'one',type:'expense',amount:100,category:'food',memberId:'a',userId:'u',date:'2027-01-01',note:'Shop',meta:{source:'manual'}};
const base={[f]:fam,[f+'/members/a']:{userId:'u'},[f+'/members/b']:{userId:'v'},[p]:row,[g]:{id:'goal',currentAmount:700}};
const scope={uid:'u',actorMemberId:'a',policy:'family',displayScope:'all'};
const del=(expected=row,check=()=>{},policy=scope)=>store.deleteTransactionWithGoal('f','one',undefined,{expected:captureTransactionEditSnapshot(expected),scope:policy,assertCurrent:check});

test('ordinary editor delete compares the original complete snapshot; no stale write or goal reversal',async()=>{
 for(const patch of [{amount:450},{meta:{source:'edited'}},{memberId:'b'},{category:'savings',linkedGoalId:'goal',amount:450}]){
  const peer={...row,...patch};store.reset({...base,[p]:peer});
  await assert.rejects(del(),{message:STALE_TRANSACTION_EDIT});assert.equal(store.count(),0);
  assert.deepEqual(store.rows.get(p),peer);assert.equal(store.rows.get(g).currentAmount,700);
 }
});

test('unchanged, physical absence and linked goal deletion have distinct outcomes; zero double reversal',async()=>{
 store.reset(base);assert.equal(await del(),true);assert.equal(store.count(),1);assert.equal(await del(),false);assert.equal(store.count(),1);
 const transfer={...row,amount:450,category:'savings',linkedGoalId:'goal'};store.reset({...base,[p]:transfer});
 assert.equal(await del(transfer),true);assert.equal(store.rows.get(g).currentAmount,250);assert.equal(await del(transfer),false);assert.equal(store.rows.get(g).currentAmount,250);
 const legacy={...row,amount:0};store.reset({...base,[p]:legacy});assert.equal(await del(legacy),true);
});

test('scope checked server-side before write and checked against live editor again after reads',async()=>{
 const transfer={...row,amount:450,category:'savings',linkedGoalId:'goal'};const foreign={...row,memberId:'b'};
 for(const [seed,expected,policy,text] of [
  [{...base,[f]:{...fam,budgetPolicy:'personal'}},row,scope,/режим изменился/],
  [{...base,[f+'/members/a']:{userId:'v'}},row,scope,/режим изменился/],
  [{...base,[p]:foreign},foreign,{...scope,displayScope:'own'},/только собственные/],
  [{...base,[p]:{...row,memberId:'missing'}},{...row,memberId:'missing'},scope,/Участник операции недоступен/],
 ]){
  store.reset(seed);await assert.rejects(del(expected,()=>{},policy),text);assert.equal(store.count(),0);
 }
 store.reset({...base,[p]:transfer});let current=true;store.onRead(k=>{if(k===g)current=false;});
 await assert.rejects(del(transfer,()=>{if(!current)throw Error(TRANSACTION_EDIT_SCOPE_CHANGED);}),{message:TRANSACTION_EDIT_SCOPE_CHANGED});assert.equal(store.count(),0);
 store.reset({...base,[p]:transfer});store.onRead(k=>{if(k===g)store.auth.currentUser={uid:'other'};});
 await assert.rejects(del(transfer),{message:TRANSACTION_EDIT_SCOPE_CHANGED});assert.equal(store.count(),0);
});


test('exact goal link, valid two-decimal amounts and permitted goal scope are required before deletion',async()=>{
 const transfer={...row,amount:100,category:'savings',linkedGoalId:'goal'};
 const mine={id:'goal',memberId:'a',currentAmount:700};
 for(const value of [-100,0,'100',Infinity,NaN,0.0001,10.001,90071992547410]){
  const invalid={...transfer,amount:value};store.reset({...base,[p]:invalid,[g]:mine});
  await assert.rejects(del(invalid),/Некорректная сумма или связь/);assert.equal(store.count(),0);assert.deepEqual(store.rows.get(g),mine);assert.deepEqual(store.rows.get(p),invalid);
 }
 for(const value of ['unknown',null,Infinity,NaN,-1,700.001,90071992547410]){
  const invalid={...mine,currentAmount:value};store.reset({...base,[p]:transfer,[g]:invalid});
  await assert.rejects(del(transfer),/Некорректный остаток/);assert.equal(store.count(),0);assert.deepEqual(store.rows.get(g),invalid);
 }
 const overflow={...transfer,type:'income',amount:90071992547409.9};store.reset({...base,[p]:overflow,[g]:mine});
 await assert.rejects(del(overflow),/Некорректный остаток/);assert.equal(store.count(),0);
 const orphan={...transfer,linkedGoalId:undefined};store.reset({...base,[p]:orphan,[g]:mine});
 await assert.rejects(store.deleteTransactionWithGoal('f','one',mine,{expected:captureTransactionEditSnapshot(orphan),scope,assertCurrent:()=>{}}),/без привязанной накопительной цели/);
 assert.equal(store.count(),0);assert.deepEqual(store.rows.get(g),mine);
 for(const memberId of ['b',undefined]){
  store.reset({...base,[p]:transfer,[g]:{...mine,memberId}});
  await assert.rejects(del(transfer,()=>{},{...scope,displayScope:'own'}),/недоступна в текущем режиме/);assert.equal(store.count(),0);
  assert.equal(await del(transfer),true,'Joint display must still permit explicitly linked shared/unowned goal');
  assert.equal(store.rows.get(g).currentAmount,600);
 }
 store.reset({...base,[p]:transfer,[g]:mine});
 assert.equal(await del(transfer,()=>{},{...scope,displayScope:'own'}),true);assert.equal(store.rows.get(g).currentAmount,600);
 for(const external of [{...row,category:'savings',externalSavingsConfirmed:true},{...row,category:'transfer',savingsAccountScope:'shared'},{...row,amount:0}]){
  store.reset({...base,[p]:external,[g]:mine});assert.equal(await del(external),true);assert.deepEqual(store.rows.get(g),mine);
 }
 const conflicting={...transfer,savingsAccountScope:'shared'};store.reset({...base,[p]:conflicting,[g]:mine});
 await assert.rejects(del(conflicting),/Некорректная сумма или связь/);assert.equal(store.count(),0);
});
