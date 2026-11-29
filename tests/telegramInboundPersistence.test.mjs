import test from 'node:test';
import assert from 'node:assert/strict';
import {commitTelegramMessage} from '../lib/telegramInboundPersistence.js';

// Optimistic transaction double: staged writes, version conflicts, retry and ambiguous commit result.
function fixture(){
 const docs=new Map([['binding/101',{uid:'u1',familyId:'f1',memberId:'p1'}],['binding/102',{uid:'u2',familyId:'f1',memberId:'p2'}]]);
 let version=0,failBefore=false,failAfter=false,attempts=0;
 const db={doc:path=>({path}),async runTransaction(fn){
  for(let n=0;n<10;n++){
   attempts++;const start=version,staged=new Map();
   const tx={async get(ref){assert.equal(staged.size,0,'read after write');const value=docs.get(ref.path);return {exists:value!==undefined,data:()=>structuredClone(value)};},create(ref,value){assert(!staged.has(ref.path));staged.set(ref.path,structuredClone(value));}};
   const result=await fn(tx);
   if(version!==start)continue;
   if(failBefore){failBefore=false;throw Error('before commit');}
   for(const path of staged.keys())assert(!docs.has(path),'create must not overwrite');
   for(const [path,value] of staged)docs.set(path,value);
   if(staged.size)version++;
   if(failAfter){failAfter=false;throw Error('unknown commit result');}
   return result;
  }
  throw Error('retry limit');
 }};
 const resolveActor=async({tx,context})=>{
  if(context.header!=='trusted')throw Error('Telegram link denied');
  const actor=(await tx.get(db.doc('binding/'+context.update.message.from.id))).data();
  if(!actor)throw Error('Telegram link denied');return actor;
 };
 const put=(path,value)=>{docs.set(path,value);version++;};
 const remove=path=>{docs.delete(path);version++;};
 return {db,docs,resolveActor,put,remove,failBefore:()=>{failBefore=true;},failAfter:()=>{failAfter=true;},attempts:()=>attempts};
}
const context=(id=101,messageId=1,text='/add 12.34 food',updateId=1,botId='99')=>({botId,header:'trusted',update:{update_id:updateId,message:{message_id:messageId,date:1795990000,text,from:{id,is_bot:false},chat:{id,type:'private'}}}});
const expense=()=>({collection:'transactions',fields:{type:'expense',amount:12.34,category:'food',note:'Кофе',date:'2026-11-30T12:00:00.000Z'}});
const shopping=()=>({collection:'shopping',fields:{title:'Молоко',amount:'1',unit:'л',category:'dairy',completed:false,priority:'medium'}});
const run=(f,ctx=context(),prepareRecord=expense)=>commitTelegramMessage({db:f.db,context:ctx,resolveActor:f.resolveActor,prepareRecord});
const records=(f,collection)=>[...f.docs.entries()].filter(([path])=>path.includes('/'+collection+'/'));
const receipts=f=>[...f.docs.entries()].filter(([path])=>path.startsWith('budgetTelegramReceipts/'));

test('creates transaction and permanent receipt atomically with verified owner',async()=>{const f=fixture();const r=await run(f);assert.equal(r.status,'created');assert.equal(records(f,'transactions').length,1);assert.equal(receipts(f).length,1);const row=records(f,'transactions')[0][1];assert.equal(row.amount,12.34);assert.equal(row.memberId,'p1');assert.equal(row.userId,'u1');assert.equal(row.id,r.recordId);});
test('same message retried with another update ID is not a new operation',async()=>{const f=fixture();const first=await run(f);const retry=await run(f,context(101,1,'/add 12.34 food',900),()=>{throw Error('must not prepare again');});assert.deepEqual(retry,{...first,status:'existing'});assert.equal(records(f,'transactions').length,1);});
test('two identical purchases in different messages remain separate',async()=>{const f=fixture();await run(f,context(101,1,'/shopping milk'),shopping);await run(f,context(101,2,'/shopping milk'),shopping);assert.equal(records(f,'shopping').length,2);assert.equal(receipts(f).length,2);assert.equal(records(f,'transactions').length,0);});
test('same message ID in different private chats and bots is independent',async()=>{const f=fixture();await run(f);await run(f,context(102));await run(f,context(101,1,'/add 12.34 food',1,'100'));assert.equal(records(f,'transactions').length,3);assert.deepEqual(records(f,'transactions').map(([,row])=>row.memberId).sort(),['p1','p1','p2']);});
test('parallel duplicate deliveries create only one record',async()=>{const f=fixture();const results=await Promise.all([run(f),run(f),run(f)]);assert.equal(results.filter(r=>r.status==='created').length,1);assert.equal(results.filter(r=>r.status==='existing').length,2);assert.equal(records(f,'transactions').length,1);assert(f.attempts()>3);});
test('failure before commit leaves neither record nor receipt; retry creates both',async()=>{const f=fixture();f.failBefore();await assert.rejects(run(f),/before commit/);assert.equal(records(f,'transactions').length,0);assert.equal(receipts(f).length,0);assert.equal((await run(f)).status,'created');});
test('unknown commit outcome retries against receipt without writing twice',async()=>{const f=fixture();f.failAfter();await assert.rejects(run(f),/unknown commit result/);assert.equal((await run(f)).status,'existing');assert.equal(records(f,'transactions').length,1);});
test('deleting or editing the original record never causes a replay to recreate it',async()=>{const f=fixture();await run(f);const [path]=records(f,'transactions')[0];f.remove(path);assert.equal((await run(f)).status,'existing');assert.equal(records(f,'transactions').length,0);assert.equal(receipts(f).length,1);});
test('rebind or changed payload cannot reuse an old receipt',async()=>{const f=fixture();await run(f);await assert.rejects(run(f,context(101,1,'/add 999 food')),/receipt conflict/);f.put('binding/101',{uid:'u3',familyId:'f2',memberId:'p3'});await assert.rejects(run(f),/receipt conflict/);assert.equal(records(f,'transactions').length,1);});
test('revoked or forged sender denied even when receipt exists',async()=>{const f=fixture();await run(f);await assert.rejects(run(f,{...context(),header:'fake'}),/link denied/);f.remove('binding/101');await assert.rejects(run(f),/link denied/);});
test('untrusted ownership fields cannot override verified owner and reserved ID',async()=>{const f=fixture();await run(f,context(),()=>({collection:'transactions',fields:{...expense().fields,id:'victim',memberId:'p2',userId:'u2'}}));const row=records(f,'transactions')[0][1];assert.equal(row.memberId,'p1');assert.equal(row.userId,'u1');assert.notEqual(row.id,'victim');});
test('unsupported record types, unknown fields, malformed message and existing ID fail closed',async()=>{const f=fixture();for(const prepare of [()=>({collection:'goals',fields:{}}),()=>({collection:'transactions',fields:{...expense().fields,linkedGoalId:'g1'}}),()=>null])await assert.rejects(run(f,context(),prepare));const malformed=context();malformed.update.message.message_id=0;await assert.rejects(run(f,malformed));assert.equal(receipts(f).length,0);await run(f);const [receiptPath]=receipts(f)[0];f.remove(receiptPath);await assert.rejects(run(f),/record conflict/);assert.equal(records(f,'transactions').length,1);});
