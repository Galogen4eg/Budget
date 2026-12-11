const test=require('node:test');
const assert=require('node:assert/strict');
const {createAlfaSyncControl,QUEUE_MS,RUN_MS}=require('../alfaSyncControl.cjs');
function fixture(){
 let time=1800000000000,n=0;const rows=new Map();let queue=Promise.resolve();
 const store={read:async uid=>rows.get(uid),change:(uid,fn)=>{
  const task=queue.then(()=>{const next=fn(structuredClone(rows.get(uid)));rows.set(uid,next);return structuredClone(next);});
  queue=task.catch(()=>{});return task;
 }};
 return {service:createAlfaSyncControl({store,now:()=>time,uuid:()=>String(++n),random:()=>String(++n).padStart(64,'0')}),advance:ms=>time+=ms,now:()=>time,rows};
}
test('pairing is owner-scoped and stores only a hash; rotation revokes previous token',async()=>{
 const {service,rows}=fixture();
 const a=await service.user('a',{action:'pair'});
 const b=await service.user('b',{action:'pair'});
 assert.ok(a.pairingToken);assert.notEqual(a.pairingToken,b.pairingToken);
 assert.ok(!JSON.stringify(rows.get('a')).includes(a.pairingToken.split('.')[1]));
 assert.equal((await service.user('a',{action:'status'})).pairingToken,undefined);
 await assert.rejects(service.agent(b.pairingToken.replace(/^[^.]+/,'YQ'),{action:'poll',task:{state:'ready'}}),/unauthenticated/);
 await service.user('a',{action:'pair'});
 await assert.rejects(service.agent(a.pairingToken,{action:'poll',task:{state:'ready'}}),/unauthenticated/);
});
test('atomic duplicate request prevention and one claim; no blind retry after expiry',async()=>{
 const f=fixture(),s=f.service,key=(await s.user('a',{action:'pair'})).pairingToken;
 await s.agent(key,{action:'poll',task:{state:'ready'}});
 const requests=await Promise.allSettled([s.user('a',{action:'request'}),s.user('a',{action:'request'})]);
 assert.equal(requests.filter(x=>x.status==='fulfilled').length,1);
 const results=await Promise.all([s.agent(key,{action:'poll',task:{state:'ready'}}),s.agent(key,{action:'poll',task:{state:'ready'}})]);
 const id=results.find(r=>r.claim).claim;assert.equal(results.filter(r=>r.claim).length,1);
 await s.agent(key,{action:'progress',id,task:{state:'running'},stage:'importing'});
 assert.equal((await s.user('a',{action:'status'})).job.stage,'importing');
 f.advance(RUN_MS+1);
 assert.equal((await s.agent(key,{action:'poll',task:{state:'ready'}})).claim,null);
 assert.equal((await s.user('a',{action:'status'})).journal[0].code,'RUN_TIMEOUT');
});
test('offline expiry, scheduled running guard, cancellation and result evidence',async()=>{
 const f=fixture(),s=f.service,key=(await s.user('a',{action:'pair'})).pairingToken;
 await s.user('a',{action:'request'});f.advance(QUEUE_MS+1);
 assert.equal((await s.agent(key,{action:'poll',task:{state:'ready'}})).claim,null);
 await s.user('a',{action:'request'});
 assert.equal((await s.agent(key,{action:'poll',task:{state:'running'}})).claim,null);
 assert.equal((await s.user('a',{action:'status'})).journal[0].code,'ALREADY_RUNNING');
 await assert.rejects(s.user('a',{action:'request'}),/busy/);
 await s.agent(key,{action:'poll',task:{state:'ready'}});
 await s.user('a',{action:'request'});await s.user('a',{action:'cancel'});
 await s.user('a',{action:'request'});
 const {claim:id}=await s.agent(key,{action:'poll',task:{state:'ready'}});
 await assert.rejects(s.agent(key,{action:'finish',id,task:{state:'ready',lastRun:f.now(),result:0},outcome:'verified',code:'OK'}),/bad-request/);
 await s.agent(key,{action:'finish',id,task:{state:'ready',lastRun:f.now(),result:0,outcome:'unverified',code:'LOG_UNVERIFIED'},outcome:'unverified',code:'LOG_UNVERIFIED'});
 assert.equal((await s.user('a',{action:'status'})).journal[0].outcome,'unverified');
});
test('scheduled runs observed once, successful manual import requires log evidence',async()=>{
 const f=fixture(),s=f.service,key=(await s.user('a',{action:'pair'})).pairingToken;
 const obs={state:'ready',lastRun:f.now(),result:1,outcome:'failed',code:'ERR_CONNECTION_TIMED_OUT'};
 await s.agent(key,{action:'poll',task:obs});await s.agent(key,{action:'poll',task:obs});
 assert.equal((await s.user('a',{action:'status'})).journal.length,1);
 await s.user('a',{action:'request'});
 const {claim:id}=await s.agent(key,{action:'poll',task:obs});f.advance(10000);
 const done={state:'ready',lastRun:f.now(),result:0,outcome:'verified',code:'OK'};
 await s.agent(key,{action:'finish',id,task:done,outcome:'verified',code:'OK'});
 await s.agent(key,{action:'poll',task:done});
 const state=await s.user('a',{action:'status'});
 assert.equal(state.journal.length,2);assert.equal(state.journal[0].outcome,'verified');assert.equal(state.job,null);
});
