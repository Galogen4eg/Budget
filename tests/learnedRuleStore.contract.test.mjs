import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
// Controlled transaction contract test: this executes the actual production
// store functions with a minimal in-memory Firestore transaction adapter. It
// is not evidence of Auth/rules; the separate authenticated CI bridge covers that.
const source=readFileSync(new URL('../utils/learnedRuleStore.ts',import.meta.url),'utf8')
 .replace(/^import .* from 'firebase\/firestore';\n/gm,'')
 .replace(/^import .* from '\.\.\/firebase';\n/gm,'')
 .replace(/^import type .* from '\.\.\/types';\n/gm,'')
 .replace(/^import .* from '\.\/db';\n/gm,'')
 .replace("from './learnedRuleMutation';","from '"+new URL('../utils/learnedRuleMutation.ts',import.meta.url).href+"';");
const mock=`
const db={};const auth={currentUser:{uid:'u'}};const deletion=Symbol('delete');
let records=new Map(), committed=[], failOn='', readHook=null;
const doc=(_db,...parts)=>parts.join('/');const deleteField=()=>deletion;
const cleanForFirestore=value=>JSON.parse(JSON.stringify(value));
const runTransaction=async(_db,body)=>{
 const writes=[];const tx={get:async ref=>{if(readHook)readHook(ref);if(ref===failOn)throw Error('denied');const value=records.get(ref);return {id:ref.split('/').at(-1),exists:()=>value!==undefined,data:()=>value===undefined?undefined:structuredClone(value)};},
 update:(ref,patch)=>{if(!records.has(ref))throw Error('missing');writes.push({op:'update',ref,patch});},set:(ref,value)=>writes.push({op:'set',ref,patch:value})};
 const result=await body(tx);
 for(const w of writes){if(w.op==='set'){records.set(w.ref,structuredClone(w.patch));}else{const next={...records.get(w.ref)};for(const [k,v] of Object.entries(w.patch)){if(v===deletion)delete next[k];else next[k]=v;}records.set(w.ref,next);}committed.push(w);}
 return result;
};
export const init=input=>{records=new Map(Object.entries(input));committed=[];failOn='';readHook=null;auth.currentUser={uid:'u'};};
export const get=ref=>records.get(ref);
export const writes=()=>committed;
export const deny=ref=>failOn=ref;
export const hook=fn=>readHook=fn;
`;
const code=ts.transpileModule(mock+'\n'+source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const store=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const scope={familyId:'f',uid:'u',memberId:'a',policy:'family',displayScope:'all'};
const rule={id:'rule',categoryId:'food',cleanName:'New',keyword:'SHOP'};
const base={'families/f':{members:['u','v'],budgetPolicy:'family'},'families/f/members/a':{userId:'u'},'families/f/categories/food':{id:'food',label:'Food',transactionType:'expense'},'families/f/rules/unrelated':{id:'unrelated',keyword:'other',categoryId:'food'}};
const path=id=>'families/f/transactions/'+id;
const row={id:'changed',amount:200,type:'expense',category:'food',memberId:'a',note:'Old',rawNote:'SHOP',date:'2027-01-01',payee:'Merchant',metadata:{proof:'keep'}};
const apply=(candidateIds,assertCurrent=()=>{})=>store.applyLearnedRuleToExistingTransactions({...scope,rule,candidateIds},assertCurrent);
test('store reads fresh rows, only patch chosen fields, no missing-document resurrection, append exact rule',async()=>{
 store.init({...base,[path('changed')]:row,[path('mismatch')]:{...row,id:'mismatch',rawNote:'DIFFERENT'},[path('linked')]:{...row,id:'linked',linkedGoalId:'g'}});
 await store.appendLearnedRule(scope,rule,()=>{});await store.appendLearnedRule(scope,rule,()=>{});
 await assert.rejects(store.appendLearnedRule(scope,{...rule,cleanName:'conflict'},()=>{}),/другими параметрами/);
 assert.deepEqual(store.get('families/f/rules/rule'),rule);
 assert.deepEqual(store.get('families/f/rules/unrelated'),base['families/f/rules/unrelated']);
 assert.deepEqual(await apply(['changed','deleted','mismatch','linked']),{changed:1,unchanged:1,missing:1,skipped:1,denied:0,unprocessed:0});
 assert.deepEqual(store.get(path('changed')),{...row,note:'New'});
 assert.equal(store.get(path('deleted')),undefined);
 assert.deepEqual(store.writes().map(w=>[w.op,w.ref,Object.keys(w.patch)]),[['set','families/f/rules/rule',Object.keys(rule)],['update',path('changed'),['note']]]);
});
test('scope interruption and partial batch denial retain confirmed prior operations and report exact status',async()=>{
 const input={...base};for(let i=0;i<42;i++)input[path('r'+i)]={...row,id:'r'+i};store.init(input);
 await store.appendLearnedRule(scope,rule,()=>{});store.deny(path('r40'));
 assert.deepEqual(await apply(Array.from({length:42},(_,i)=>'r'+i)),{changed:40,unchanged:0,missing:0,skipped:0,denied:2,unprocessed:0});
 assert.equal(store.get(path('r39')).note,'New');assert.equal(store.get(path('r40')).note,'Old');
 store.init({...base,[path('changed')]:row});await store.appendLearnedRule(scope,rule,()=>{});
 let scopeChanged=false;store.hook(ref=>{if(ref===path('changed'))scopeChanged=true;});
 const result=await apply(['changed'],()=>{if(scopeChanged)throw Error('scope changed');});
 assert.equal(result.denied,1);assert.deepEqual(store.get(path('changed')),row);
});

test('current own-display and stored-rule scope cannot update a peer or a removed rule',async()=>{
 const peer={...row,id:'peer',memberId:'b'};
 store.init({...base,[path('changed')]:row,[path('peer')]:peer});await store.appendLearnedRule(scope,rule,()=>{});
 const own={...scope,displayScope:'own',rule,candidateIds:['changed','peer']};
 assert.deepEqual(await store.applyLearnedRuleToExistingTransactions(own,()=>{}),{changed:1,unchanged:0,missing:0,skipped:1,denied:0,unprocessed:0});
 assert.deepEqual(store.get(path('peer')),peer);assert.equal(store.get(path('changed')).note,'New');
 store.init({...base,[path('peer')]:peer});
 assert.deepEqual(await apply(['peer']),{changed:0,unchanged:0,missing:0,skipped:0,denied:1,unprocessed:0});
 assert.deepEqual(store.get(path('peer')),peer);
});
