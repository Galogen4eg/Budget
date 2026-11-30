import test from 'node:test';
import assert from 'node:assert/strict';
import {issueTelegramLink,completeTelegramLink,revokeTelegramLink,resolveTelegramActor} from '../lib/telegramInboundIdentity.js';

// Deliberately isolated transaction double; no Firebase credentials or live data.
function fixture(){
 const docs=new Map([['users/u1',{familyId:'f1'}],['users/u2',{familyId:'f1'}],['users/u3',{familyId:'f2'}],['families/f1',{members:['u1','u2']}],['families/f2',{members:['u3']}],['families/f1/members/profile1',{userId:'u1'}],['families/f1/members/profile2',{userId:'u2'}],['families/f2/members/profile3',{userId:'u3'}]]);
 const snap=(path,data)=>({id:path.split('/').at(-1),exists:data!==undefined,data:()=>structuredClone(data)});
 const db={doc:path=>({path}),collection:path=>({where:(_field,_op,uid)=>({limit:limit=>({path,uid,limit})})}),async runTransaction(fn){
  const writes=[];const tx={async get(ref){assert.equal(writes.length,0,'all reads must precede writes');if(ref.uid){const rows=[...docs].filter(([key,value])=>key.startsWith(ref.path+'/')&&key.split('/').length===ref.path.split('/').length+1&&value.userId===ref.uid).slice(0,ref.limit);return {docs:rows.map(([key,value])=>snap(key,value))};}return snap(ref.path,docs.get(ref.path));},set:(ref,value)=>writes.push(()=>docs.set(ref.path,structuredClone(value))),delete:ref=>writes.push(()=>docs.delete(ref.path))};
  const result=await fn(tx);writes.forEach(write=>write());return result;
 }};return {db,docs};
}
const secret='test_only_secret_12345678901234567890';
const ctx=(id=101,options={})=>({botId:'99',secret,header:secret,update:{message:{from:{id,is_bot:false},chat:{id,type:'private'}}},...options});
const issue=(db,uid='u1',familyId='f1',now=1000)=>issueTelegramLink({db,uid,familyId,botId:'99',now:()=>now});
const complete=(db,code,context=ctx(),now=2000)=>completeTelegramLink({db,code,context,now:()=>now});
const resolve=(db,context=ctx())=>db.runTransaction(tx=>resolveTelegramActor({db,tx,context}));
const denied=p=>assert.rejects(p,/Telegram link denied/);

test('valid link uses authenticated UID and real member document; two family participants stay distinct',async()=>{const {db,docs}=fixture();const a=await issue(db);const b=await issue(db,'u2');assert.notEqual(a.code,b.code);assert.equal(JSON.stringify([...docs]).includes(a.code),false);await complete(db,a.code);await complete(db,b.code,ctx(102));assert.deepEqual(await resolve(db),{uid:'u1',familyId:'f1',memberId:'profile1'});assert.deepEqual(await resolve(db,ctx(102)),{uid:'u2',familyId:'f1',memberId:'profile2'});});
test('reject missing or wrong webhook secret before linking or resolving',async()=>{const {db}=fixture();const {code}=await issue(db);for(const header of [undefined,'',secret+'x',['x']])await denied(complete(db,code,ctx(101,{header})));await complete(db,code);await denied(resolve(db,ctx(101,{header:'wrong'})));});
test('reject group messages, channel posts, bot senders and mismatched private chat',async()=>{const {db}=fixture();const {code}=await issue(db);for(const update of [{channel_post:{}},{message:{from:{id:101,is_bot:false},chat:{id:-101,type:'group'}}},{message:{from:{id:101,is_bot:true},chat:{id:101,type:'private'}}},{message:{from:{id:101,is_bot:false},chat:{id:102,type:'private'}}}])await denied(complete(db,code,ctx(101,{update})));await complete(db,code);});
test('wrong family, removed member and ambiguous member profiles cannot issue or use a binding',async()=>{const {db,docs}=fixture();await denied(issue(db,'u1','f2'));const {code}=await issue(db);docs.set('families/f1/members/duplicate',{userId:'u1'});await denied(complete(db,code));docs.delete('families/f1/members/duplicate');await complete(db,code);docs.set('users/u1',{familyId:'f2'});await denied(resolve(db));docs.set('users/u1',{familyId:'f1'});docs.set('families/f1',{members:['u2']});await denied(resolve(db));});
test('challenge is single use, expires, and is invalidated on reissue',async()=>{const {db}=fixture();const a=await issue(db);const b=await issue(db);await denied(complete(db,a.code));await denied(complete(db,b.code,ctx(),601000));const c=await issue(db);await complete(db,c.code);await denied(complete(db,c.code));await denied(issue(db));});
test('one Telegram identity cannot bind to two accounts or families; bot namespace is enforced',async()=>{const {db}=fixture();const a=await issue(db);const b=await issue(db,'u3','f2');await denied(complete(db,a.code,ctx(101,{botId:'100'})));await complete(db,a.code);await denied(complete(db,b.code));await denied(resolve(db,ctx(101,{botId:'100'})));await complete(db,b.code,ctx(103));assert.equal((await resolve(db,ctx(103))).familyId,'f2');});
test('revoke deletes binding and pending code; no stale sender may resolve',async()=>{const {db}=fixture();const a=await issue(db);await revokeTelegramLink({db,uid:'u1'});await denied(complete(db,a.code));const b=await issue(db);await complete(db,b.code);await revokeTelegramLink({db,uid:'u1'});await denied(resolve(db));const c=await issue(db,'u2');await complete(db,c.code);assert.equal((await resolve(db)).uid,'u2');});
test('tampered or orphaned binding fails closed',async()=>{const {db,docs}=fixture();const {code}=await issue(db);await complete(db,code);docs.delete('budgetTelegramAccounts/u1');await denied(resolve(db));});
