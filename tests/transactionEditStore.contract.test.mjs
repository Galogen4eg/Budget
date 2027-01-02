import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {captureTransactionEditSnapshot} from '../utils/transactionEditMutation.ts';
// Executes the exact persistence functions in a controlled in-memory transaction
// adapter. No Auth claim: the isolated Firestore/Auth CI tests exercise real rules.
const raw=readFileSync(new URL('../utils/db.ts',import.meta.url),'utf8');
const source=raw.slice(raw.indexOf('export const saveTransactionWithGoal ='),raw.indexOf('/**\n * Remove a transaction'));
const clean=raw.slice(raw.indexOf('export const cleanForFirestore'),raw.indexOf('export const cleanForFirestore')+raw.slice(raw.indexOf('export const cleanForFirestore')).indexOf('\n};')+3);
const uri=name=>new URL('../utils/'+name+'.ts',import.meta.url).href;
const pre=`
import {assertTransactionEditUnchanged,assertValidEditedTransaction,assertTransactionEditScope,planEditedSubcategory,LEGACY_TRANSACTION_EDIT,TRANSACTION_EDIT_SCOPE_CHANGED,TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE,TRANSACTION_EDIT_OWNER_UNAVAILABLE} from '${uri('transactionEditMutation')}';
import {assertOrdinaryEditKeepsExplicitLinks} from '${uri('explicitPaymentLinkEdit')}';
import {assertSavingsTransferWrite,assertSavingsTransferOpening,savingsAccountOpeningKey} from '${uri('savingsAccount')}';
import {isGoalSavingsTransfer,savingsContributionKopecks,nextSavingsGoalAmount} from '${uri('transactionSavingsConsistency')}';
import {budgetTransactionDay} from '${uri('budgetFinancialMath')}';
const assertAlfaSavedOwner=()=>{throw Error('unexpected path');};
const db={};const auth={currentUser:{uid:'u'}};const deletion=Symbol('delete');
let records=new Map(), committed=[], readHook=null,afterCommit=null;
const doc=(_db,...parts)=>parts.join('/');const deleteField=()=>deletion;
const runTransaction=async(_db,body)=>{
 const writes=[];const tx={get:async ref=>{if(readHook)readHook(ref);const value=records.get(ref);return {id:ref.split('/').at(-1),exists:()=>value!==undefined,data:()=>value===undefined?undefined:structuredClone(value)};},update:(ref,patch)=>{if(!records.has(ref))throw Error('missing');writes.push({op:'update',ref,patch});},set:(ref,value)=>writes.push({op:'set',ref,patch:value})};
 const result=await body(tx);
 for(const w of writes){if(w.op==='set'){records.set(w.ref,structuredClone(w.patch));}else{const next={...records.get(w.ref)};for(const [k,v] of Object.entries(w.patch)){if(v===deletion)delete next[k];else next[k]=v;}records.set(w.ref,next);}committed.push(w);}
 if(afterCommit)afterCommit();return result;
};
export const init=input=>{records=new Map(Object.entries(input));committed=[];readHook=null;afterCommit=null;auth.currentUser={uid:'u'};};
export const get=ref=>records.get(ref);export const writes=()=>committed;export const set=(ref,value)=>records.set(ref,value);export const hook=fn=>readHook=fn;export const onCommit=fn=>afterCommit=fn;
`;
const js=ts.transpileModule(pre+'\n'+clean+'\n'+source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const store=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const path=id=>'families/f/transactions/'+id;
const base={'families/f':{members:['u','v'],budgetPolicy:'family'},'families/f/members/a':{userId:'u'},'families/f/members/b':{userId:'v'},'families/f/categories/food':{id:'food',label:'Food',transactionType:'expense'},'families/f/categories/leaf':{id:'leaf',label:'Leaf',parentId:'food',transactionType:'expense'}};
const row={id:'one',amount:100,type:'expense',category:'leaf',subcategory:'Legacy leaf',memberId:'a',userId:'u',note:'Old',rawNote:'SHOP',date:'2027-01-01',bankMeta:{proof:'keep'}};
const scope={uid:'u',actorMemberId:'a',policy:'family',displayScope:'all'};
const intent=(expected,touched=false)=>({expected:captureTransactionEditSnapshot(expected),subcategoryTouched:touched,categoryChoice:touched?{id:'food',label:'Food'}:undefined});
const save=(next,expected,touched=false,editScope=scope,guard=()=>{})=>store.saveOrdinaryTransactionEdit('f',next,intent(expected,touched),editScope,guard);
test('exact store stale compare rejects before writes; normal edit preserves metadata, explicit parent removes only subcategory',async()=>{
 store.init({...base,[path(row.id)]:row});
 const peer={...row,amount:200};store.set(path(row.id),peer);
 await assert.rejects(save({...row,note:'Stale'},row),/Операция изменилась/);assert.deepEqual(store.get(path(row.id)),peer);assert.equal(store.writes().length,0);
 const {bankMeta,subcategory,...draft}=peer;
 await save({...draft,note:'Renamed'},peer);const renamed={...peer,note:'Renamed'};assert.deepEqual(store.get(path(row.id)),renamed);
 await save({...draft,note:'Renamed',category:'food'},renamed,true);const wanted={...renamed,category:'food'};delete wanted.subcategory;assert.deepEqual(store.get(path(row.id)),wanted);
});
test('stale goal edit cannot apply a delta and fresh edit uses actual concurrently changed goal principal',async()=>{
 const goalPath='families/f/goals/g',transfer={...row,category:'savings',subcategory:undefined,linkedGoalId:'g',amount:20};
 const cleanTransfer={...transfer};delete cleanTransfer.subcategory;
 store.init({...base,[path(row.id)]:cleanTransfer,[goalPath]:{id:'g',currentAmount:120}});
 const peer={...cleanTransfer,amount:30};await save(peer,cleanTransfer);assert.equal(store.get(goalPath).currentAmount,130);
 await assert.rejects(save({...cleanTransfer,amount:40},cleanTransfer),/Операция изменилась/);assert.equal(store.get(goalPath).currentAmount,130);assert.deepEqual(store.get(path(row.id)),peer);
 store.set(goalPath,{id:'g',currentAmount:137});await save({...peer,amount:45},peer);assert.equal(store.get(goalPath).currentAmount,152);
});
test('actual scope guard before writes and old-scope acknowledged result are distinct; malformed legacy raw sign not repaired',async()=>{
 store.init({...base,[path(row.id)]:row});
 await assert.rejects(save({...row,amount:120},row,false,{...scope,actorMemberId:'b'}),/Профиль или режим/);assert.equal(store.writes().length,0);
 let scopeChanged=false;store.hook(ref=>{if(ref==='families/f/members/a')scopeChanged=true;});
 await assert.rejects(save({...row,amount:120},row,false,scope,()=>{if(scopeChanged)throw Error('scope changed');}),/scope changed/);assert.equal(store.writes().length,0);
 store.init({...base,[path(row.id)]:row});scopeChanged=false;store.onCommit(()=>scopeChanged=true);
 await assert.rejects(save({...row,amount:120},row,false,scope,()=>{if(scopeChanged)throw Error('scope changed');}),/сохранены в предыдущем сеансе/);assert.equal(store.get(path(row.id)).amount,120);
 store.init({...base,[path(row.id)]:{...row,amount:-100}});await assert.rejects(save({...row,amount:200},row),/требуют сверки/);assert.equal(store.get(path(row.id)).amount,-100);assert.equal(store.writes().length,0);
});

test('a concurrent category reparent/rename aborts before any write',async()=>{
 store.init({...base,[path(row.id)]:row});
 const next={...row,category:'food',subcategory:undefined};
 store.set('families/f/categories/food',{...base['families/f/categories/food'],parentId:'leaf'});
 await assert.rejects(save(next,row,true),/Категория операции изменилась/);
 assert.equal(store.writes().length,0);assert.deepEqual(store.get(path(row.id)),row);
 store.set('families/f/categories/food',{...base['families/f/categories/food'],label:'New Food'});
 await assert.rejects(save(next,row,true),/Категория операции изменилась/);
 assert.equal(store.writes().length,0);assert.deepEqual(store.get(path(row.id)),row);
});

test('missing prior linked goal cannot be recreated from stale positive or zero delta; new valid link retains create contract',async()=>{
 const transfer={...row,category:'savings',linkedGoalId:'g',amount:20};
 const goal={id:'g',currentAmount:120,memberId:'a'};
 store.init({...base,[path(row.id)]:transfer});
 for(const amount of [25,20])await assert.rejects(store.saveOrdinaryTransactionEdit('f',{...transfer,amount},intent(transfer),scope,()=>{},goal),/Накопительная цель удалена/);
 assert.equal(store.writes().length,0);assert.deepEqual(store.get(path(row.id)),transfer);assert.equal(store.get('families/f/goals/g'),undefined);
 const ordinary={...row,category:'food',subcategory:undefined};delete ordinary.subcategory;
 store.init({...base,[path(row.id)]:ordinary,'families/f/categories/savings':{id:'savings',label:'Savings'}});
 await store.saveOrdinaryTransactionEdit('f',{...ordinary,category:'savings',linkedGoalId:'g'}, {...intent(ordinary,true),categoryChoice:{id:'savings',label:'Savings'}},scope,()=>{},goal,true);
 assert.equal(store.get('families/f/goals/g').currentAmount,100);
});

test('scoped manual edit rejects inferred legacy goal, hidden owner and invalid goal accounting atomically',async()=>{
 const transfer={...row,category:'savings',linkedGoalId:'g',amount:20};
 const gp='families/f/goals/g', own={id:'g',currentAmount:700,memberId:'a'}, next={...transfer,amount:50};
 for(const value of ['unknown',null,Infinity,NaN,-1,700.001,90071992547410]){
  const goal={...own,currentAmount:value};store.init({...base,[path(row.id)]:transfer,[gp]:goal});
  await assert.rejects(save(next,transfer),/Некорректный остаток/);assert.equal(store.writes().length,0);assert.deepEqual(store.get(gp),goal);
 }
 for(const value of [-100,0,20.001,0.000000001,NaN]){
  const legacy={...transfer,amount:value};store.init({...base,[path(row.id)]:legacy,[gp]:own});
  await assert.rejects(save(next,legacy));assert.equal(store.writes().length,0);
 }
 const orphan={...transfer,linkedGoalId:undefined};store.init({...base,[path(row.id)]:orphan,[gp]:own});
 await assert.rejects(store.saveOrdinaryTransactionEdit('f',next,intent(orphan),scope,()=>{},own),/не привязан к накопительной цели/);
 assert.equal(store.writes().length,0);assert.deepEqual(store.get(gp),own);
 for(const memberId of ['b',undefined]){
  const hidden={...own,memberId};store.init({...base,[path(row.id)]:transfer,[gp]:hidden});
  for(const intended of [next,transfer])await assert.rejects(save(intended,transfer,false,{...scope,displayScope:'own'}),/недоступна в текущем режиме/);
  assert.equal(store.writes().length,0);assert.deepEqual(store.get(gp),hidden);
  await save(next,transfer);assert.equal(store.get(gp).currentAmount,730);
 }
 store.init({...base,[path(row.id)]:transfer,[gp]:own});
 await save(next,transfer,false,{...scope,displayScope:'own'});assert.equal(store.get(gp).currentAmount,730);
});

test('scoped new manual transfer uses explicit valid goal; authorized new goal creation is distinct from recreating a deleted goal',async()=>{
 const add={...row,id:'new',category:'savings',linkedGoalId:'g',amount:20};
 const gp='families/f/goals/g', own={id:'g',currentAmount:700,memberId:'a'};
 const create=(tx=add,goal=own,policy=scope,allowNewGoal=false,guard=()=>{})=>store.saveOrdinaryTransactionAdd('f',tx,policy,guard,goal,allowNewGoal);
 for(const [seed,tx,policy,err] of [
  [{...base,[gp]:{...own,memberId:'b'}},add,{...scope,displayScope:'own'},/недоступна в текущем режиме/],
  [{...base,[gp]:{...own,currentAmount:'unknown'}},add,scope,/Некорректный остаток/],
  [{...base,[gp]:own},{...add,amount:0.0000000001},scope,/сумму и дату/],
  [{...base,[gp]:own},{...add,linkedGoalId:undefined},scope,/не привязан/],
  [{...base,[gp]:own},{...add,memberId:'missing'},scope,/Участник операции недоступен/],
  [base,add,scope,/Накопительная цель удалена/],
 ]){
  store.init(seed);await assert.rejects(create(tx,own,policy),err);assert.equal(store.writes().length,0);assert.equal(store.get(path(add.id)),undefined);
 }
 store.init({...base,[gp]:own});
 await assert.rejects(create(add,own,scope,true),/уже существует/);assert.equal(store.writes().length,0);
 await create(add,own,{...scope,displayScope:'own'});assert.equal(store.get(gp).currentAmount,720);assert.equal(store.get(path(add.id)).linkedGoalId,'g');
 store.init(base);await create(add,own,{...scope,displayScope:'own'},true);assert.equal(store.get(gp).currentAmount,20);
 store.init({...base,[gp]:{...own,memberId:undefined}});await create();assert.equal(store.get(gp).currentAmount,720);
 store.init({...base,[gp]:{...own,currentAmount:90071992547409.9}});await assert.rejects(create(),/Некорректный остаток/);assert.equal(store.writes().length,0);
 store.init({...base,[gp]:own});let current=true;store.hook(ref=>{if(ref===gp)current=false});
 await assert.rejects(create(add,own,scope,false,()=>{if(!current)throw Error('scope changed')}),/scope changed/);assert.equal(store.writes().length,0);
 const ordinary={...add,category:'food',linkedGoalId:undefined};store.init(base);await create(ordinary);assert.equal(store.get(path(add.id)).amount,20);
});
