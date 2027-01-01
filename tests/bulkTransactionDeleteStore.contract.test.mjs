import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {planPeriodDeletion,planDuplicateDeletion} from '../utils/bulkTransactionDelete.ts';
const raw=readFileSync(new URL('../utils/db.ts',import.meta.url),'utf8');
const source=raw.slice(raw.indexOf('export async function commitBulkTransactionDeletion'),raw.indexOf('/**\n * Атомарный перевод средств',raw.indexOf('export async function commitBulkTransactionDeletion')));
const uri=new URL('../utils/bulkTransactionDelete.ts',import.meta.url).href;
const pre=`
import {assertBulkDeletePlan,assertBulkDeleteRows,assertBulkDeleteScope,bulkDeleteOwnerIds,BULK_DELETE_STALE,BULK_DELETE_SCOPE} from '${uri}';
const db={};const auth={currentUser:{uid:'u'}};let records=new Map(),reads=[],writes=[],hook=null,deny=false;
const doc=(_db,...parts)=>parts.join('/');
const runTransaction=async(_db,body)=>{
 const pending=[];const tx={get:async ref=>{reads.push(ref);if(hook)hook(ref);const value=records.get(ref);return{id:ref.split('/').at(-1),exists:()=>value!==undefined,data:()=>structuredClone(value)};},delete:ref=>pending.push(ref)};
 const result=await body(tx);if(deny)throw Object.assign(Error('denied'),{code:'permission-denied'});
 for(const ref of pending){records.delete(ref);writes.push(ref);}return result;
};
export const init=input=>{records=new Map(Object.entries(input));reads=[];writes=[];hook=null;deny=false;auth.currentUser={uid:'u'};};
export const get=ref=>records.get(ref);export const set=(ref,v)=>records.set(ref,v);export const remove=ref=>records.delete(ref);
export const observed=()=>({reads:[...reads],writes:[...writes]});export const onRead=fn=>hook=fn;export const setDeny=()=>deny=true;export const setUid=uid=>auth.currentUser={uid};
`;
const js=ts.transpileModule(pre+'\n'+source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const store=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const path=id=>'families/f/transactions/'+id;
const scope={familyId:'f',uid:'u',actorMemberId:'a',policy:'family',displayScope:'all'};
const family={'families/f':{members:['u','v'],budgetPolicy:'family'},'families/f/members/a':{userId:'u'},'families/f/members/b':{userId:'v'}};
const row=(id,changes={})=>({id,memberId:'a',userId:'u',date:'2027-01-01',amount:100,category:'food',type:'expense',note:'Merchant',rawNote:'Bank Merchant',bankMeta:{proof:true},...changes});
const a=row('a'),b=row('b',{memberId:'b',userId:'v'}),c=row('c'),newRow=row('new');
const period=planPeriodDeletion([a,b],'2027-01-01','2027-01-01',scope);
const dup=planDuplicateDeletion([a,c],[{key:'a',items:[a,c]}],['a'],scope);
const init=()=>store.init({...family,[path('a')]:a,[path('b')]:b,[path('c')]:c,[path('new')]:newRow,'families/f/goals/g':{currentAmount:123},'families/f/config/settings':{manualPaidExpenses:{one:['bill']}}});
const save=(plan,guard=()=>{})=>store.commitBulkTransactionDeletion('f',plan,guard);
test('exact DB transaction succeeds only for frozen period selection, no newly matching, unrelated or side effects',async()=>{
 init();assert.equal(await save(period),2);
 assert.deepEqual(store.observed().writes,[path('a'),path('b')]);assert.equal(store.get(path('a')),undefined);assert.equal(store.get(path('b')),undefined);
 assert.deepEqual(store.get(path('c')),c);assert.deepEqual(store.get(path('new')),newRow);assert.deepEqual(store.get('families/f/goals/g'),{currentAmount:123});
 assert.deepEqual(store.get('families/f/config/settings'),{manualPaidExpenses:{one:['bill']}});
 assert.equal(store.observed().reads.length,5);
});
test('any stale/missing/protected selected row aborts all writes',async()=>{
 for(const mutation of [()=>store.set(path('b'),{...b,amount:200}),()=>store.set(path('b'),{...b,linkedGoalId:'g'}),()=>store.set(path('b'),{...b,bankMeta:{proof:false}}),()=>store.remove(path('b'))]){
  init();mutation();await assert.rejects(save(period),/История изменилась/);assert.deepEqual(store.observed().writes,[]);assert.deepEqual(store.get(path('a')),a);
 }
});
test('duplicate direct witness is checked in same tx and remains untouched',async()=>{
 for(const mutation of [()=>store.set(path('c'),{...c,rawNote:'changed'}),()=>store.remove(path('c'))]){
  init();mutation();await assert.rejects(save(dup),/История изменилась/);assert.deepEqual(store.observed().writes,[]);assert.deepEqual(store.get(path('a')),a);
 }
 init();assert.equal(await save(dup),1);assert.deepEqual(store.observed().writes,[path('a')]);assert.deepEqual(store.get(path('c')),c);
});
test('actual policy, actor, member and visit fail closed, denied commit never partial',async()=>{
 for(const mutation of [()=>store.setUid('v'),()=>store.set('families/f',{members:['u','v'],budgetPolicy:'personal'}),()=>store.set('families/f/members/a',{userId:'v'}),()=>store.remove('families/f/members/b')]){
  init();mutation();await assert.rejects(save(period),/Профиль или режим/);assert.deepEqual(store.observed().writes,[]);
 }
 init();await assert.rejects(store.commitBulkTransactionDeletion('another-family',period,()=>{}),/Профиль или режим/);assert.deepEqual(store.observed().reads,[]);
 init();let stale=false;store.onRead(ref=>{if(ref===path('b'))stale=true;});await assert.rejects(save(period,()=>{if(stale)throw Error('visit changed');}),/visit changed/);assert.deepEqual(store.observed().writes,[]);
 init();store.setDeny();await assert.rejects(save(period),/denied/);assert.deepEqual(store.observed().writes,[]);assert.deepEqual(store.get(path('a')),a);
});
